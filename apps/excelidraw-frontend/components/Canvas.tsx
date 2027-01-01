"use client";
import {useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo} from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuth, useUser } from "@clerk/nextjs";
import { Eye, MessageSquare } from "lucide-react";
import { MAX_PICTURE_BYTES } from "@repo/common/limits";
import type { RoomAccessMessage } from "@repo/common/share";
import type { InterviewState } from "@repo/common/types";
import { initDraw, type SequenceTarget, type UmlTarget } from "@/draw";
import { DARK_SHEET, LIGHT_SHEET } from "@/draw/ink";
import type { Shape } from "@/draw/shapes";
import { stylesOf, type Style } from "@/draw/style";
import type { ClassKind, Relation } from "@/draw/uml";
import { AssistantPanel } from "./AssistantPanel";
import { BoardBar } from "./BoardBar";
import { ChatSidebar } from "./ChatSidebar";
import { DocumentEditor } from "./DocumentEditor";
import { IconPanel } from "./IconPanel";
import { Notice, NoticeArea } from "./Notice";
import { PPTBuilder, type Slide } from "./PPTBuilder";
import { ProblemPanel } from "./ProblemPanel";
import { RoomRail, type RoomView } from "./RoomRail";
import { ScreenBar } from "./ScreenBar";
import { ShareDialog } from "./ShareDialog";
import { Timer } from "./Timer";
import { Toolbar, type Tool } from "./Toolbar";
import { VoiceInterviewer } from "./VoiceInterviewer";
import { MARGIN as SEQUENCE_EDITOR_GAP, MAX_HEIGHT as SEQUENCE_EDITOR_HEIGHT, SequenceEditor } from "./SequenceEditor";
import { StyleBar } from "./StyleBar";
import { UmlEditor } from "./UmlEditor";
import { UmlOptions } from "./UmlOptions";
import { CallButton } from "./call/CallButton";
import { useRoomCall } from "./call/call-context";
import { BriefPanel } from "./interview/BriefPanel";
import { RevealButton } from "./interview/FollowUps";
import { InterviewerPanel, panelTitle } from "./interview/InterviewerPanel";
import { RequirementStrip } from "./interview/RequirementStrip";
import { StageBar } from "./interview/StageBar";
import { WaitingPanel } from "./interview/WaitingPanel";
import { useAiInterview } from "@/hooks/useAiInterview";
import { useDsaProgress } from "@/hooks/useDsaProgress";
import { errorMessage } from "@/lib/interviews-api";
import { useInterviewsApi, type InterviewStatus } from "@/hooks/useInterviews";
import { useInterviewStage } from "@/hooks/useInterviewStage";
import { usePictureUpload } from "@/hooks/usePictureUpload";
import { canControl } from "@/lib/interviews-api";
import type { RoomWork } from "@/lib/ai-workspace";
import { ICON_DRAG, type BoardIcon } from "@/lib/board-icons";
import { diagramToCode } from "@/lib/diagram-to-code";
import { diagramToText } from "@/lib/diagram-to-text";
import { stagesFor } from "@/lib/interview-stages";
import { interviewProblem, shownProblem } from "@/lib/problem-text";
import { aiFits, readScreen, tabLabel, tabsFor, textName, writeScreen, type Round, type Screen, type ScreenChoice, type TextTab } from "@/lib/room-screen";
import { isTyping, shortcutFor, viewKeys, type PanelView } from "@/lib/shortcuts";
import { ShortcutHelp } from "./ShortcutHelp";
import { PointerRing } from "./PointerRing";
import { useCallView } from "@/hooks/useCallView";
import { LLD_PROBLEMS } from "@/config/lld-problems";

const CodeEditor = dynamic(() => import("./CodeEditor").then((m) => m.CodeEditor), {
    ssr: false,
    loading: () => <p className="p-4 text-muted">Loading code...</p>,
});

/** The panels at the right. Only one is open at a time, so the board keeps its room. */
type SidePanelName = "icons" | "tools" | "chat" | "slides" | "assistant";
/** The smallest and largest part of the width that the text can take, in percent. */
const SPLIT = { min: 20, max: 80 };

const NOTE_HEADINGS = ["In scope", "Out of scope", "Rules and assumptions", "Errors and edge cases", "Scenarios to check"] as const;

const POINTERS_KEY = "quickdraw:pointers-hidden";
// Storage can be blocked. Then the choice lasts until the page closes.
const readPointersHidden = () => { try { return localStorage.getItem(POINTERS_KEY) === "1"; } catch { return false; } };
const savePointersHidden = (hidden: boolean) => { try { localStorage.setItem(POINTERS_KEY, hidden ? "1" : "0"); } catch { /* see above */ } };

export function Canvas({
    roomId,
    socket,
    token,
    interviewStatus: status,
    access = null
    }: {
    socket: WebSocket;
    roomId: string;
    token: string;
    interviewStatus: InterviewStatus;
    /** null until the server says it. It refuses what is not allowed in any case. */
    access?: RoomAccessMessage | null;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const boardRef = useRef<HTMLDivElement>(null);
    const pointerLayerRef = useRef<HTMLDivElement>(null);
    const [others, setOthers] = useState(0);
    const [pointersHidden, setPointersHidden] = useState(readPointersHidden);
    const pointersHiddenRef = useRef(pointersHidden);
    pointersHiddenRef.current = pointersHidden;
    const [selectedTool, setSelectedTool] = useState<Tool>("rect");
    const [selectedColor, setSelectedColor] = useState<string>("black");
    const [zoom, setZoom] = useState<number>(1);
    const { user } = useUser();
    const myUserInfo = useMemo(() => {
        if (!token) return { userId: "anon", name: "Guest" };
        try {
            const parts = token.split('.');
            if (parts.length < 2) return { userId: "anon", name: "Guest" };
            const base64Url = parts[1];
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const padding = '='.repeat((4 - base64.length % 4) % 4);
            const payload = JSON.parse(window.atob(base64 + padding));
            return {
                userId: (payload.sub || payload.userId || "anon").toString(),
                name: (payload.name || payload.first_name || "User").toString()
            };
        } catch (e) {
            console.warn("Token decode failed, using 'anon'", e);
            return { userId: "anon", name: "Guest" };
        }
    }, [token]);

    const [dimensions, setDimensions] = useState({ width: 0, height: 0, ratio: 1 });
    const [splitRatio, setSplitRatio] = useState(50);

    // Ordinary rooms have no interview, so all of this stays empty for them.
    const { details, refresh: refreshInterview, patch: patchInterview } = status;
    const interview = details?.interview;
    const { live, setStage, setPaused, announce } = useInterviewStage(roomId, socket, interview);
    const track = interview?.track;
    // The server enforces this. A candidate sees nothing of the problem before the start.
    const isCandidate = interview?.role === "CANDIDATE";
    const waiting = isCandidate && !interview.startedAt;
    const canUsePanel = !!interview && canControl(interview.role);

    // What this person has beside the board. An interview with a round decides it for everyone.
    const searchParams = useSearchParams();
    const [picked, setChoice] = useState(() => readScreen(searchParams));
    // In a company interview the interviewer picks the problem for everyone, so a candidate gets no list
    const isCompany = interview?.mode === "company";
    const isGivenProblem = isCandidate && isCompany;
    const shown = isCompany && !track ? interview.shownProblem ?? null : null;
    const choice: ScreenChoice = isCompany ? { ...picked, problemId: shown?.screen === picked.screen ? shown.problemId : null } : picked;
    /** Kept while they look at another screen. Only the one in view is in the address. */
    const [problems, setProblems] = useState<Partial<Record<Screen, string | null>>>({ [choice.screen]: choice.problemId });
    const choose = (next: ScreenChoice) => {
        setChoice(next);
        setProblems((all) => ({ ...all, [next.screen]: next.problemId }));
        const kept = isCompany ? { ...next, problemId: null } : next;
        window.history.replaceState(null, "", `${window.location.pathname}${writeScreen(window.location.search, kept)}${window.location.hash}`);
    };
    // Not before the server has answered, or the switch would show for a moment in every interview
    const canSwitch = !waiting && !track && (!!interview || status.refused);
    const { screen } = choice;
    const onDsa = screen === "dsa" && !track;
    const api = useInterviewsApi();
    // Not in an interview: its results are not for a list of solved problems
    const keepsProgress = onDsa && status.refused;
    const { markOf, save: saveProgress } = useDsaProgress(api, roomId, keepsProgress);
    const isLldScreen = track ? track === "LLD" : screen === "lld";
    const tabs = tabsFor(track, screen).filter((name) => name !== "Brief" || track || !isGivenProblem || choice.problemId);

    // Each screen remembers how it was left
    const layout = track || waiting ? "interview" : screen;
    const [views, setViews] = useState<Record<Screen | "interview", RoomView>>({ board: "canvas", hld: "both", lld: "both", dsa: "both", interview: "both" });
    const viewMode = views[layout];
    const setViewMode = (view: RoomView) => setViews((all) => ({ ...all, [layout]: view }));
    const [openTabs, setOpenTabs] = useState<Partial<Record<Screen | "interview", TextTab>>>({});
    // The question can still change to another round, which may not have the tab that was open
    const tab = tabs.find((name) => name === openTabs[layout]) ?? tabs[0]!;
    const setTab = (name: TextTab) => setOpenTabs((all) => ({ ...all, [layout]: name }));
    const switchScreen = (to: Screen) => {
        choose({ screen: to, problemId: problems[to] ?? null });
        // Otherwise it would look like the board after "Board only"
        if (to !== "board") setViews((all) => ({ ...all, [to]: "both" }));
    };

    /** The last state that the server sent. */
    const [said, setSaid] = useState<InterviewState | null>(null);
    const [isShowing, setIsShowing] = useState(false);
    const aiInterview = useAiInterview({ interview, live, said, isShowing });

    const [showError, setShowError] = useState<string | null>(null);
    const showing = useRef(0);
    /** An interviewer picks a problem, and the candidate sees it. */
    const showProblem = async (problemId: string | null) => {
        if (screen === "board") return;
        const next = problemId ? { screen, problemId } : null, id = ++showing.current;
        setShowError(null);
        if (next) aiInterview.did("problem");
        setIsShowing(true);
        patchInterview({ shownProblem: next });
        try {
            const { interview: saved } = await api.showProblem(roomId, next);
            // They may have picked another one already
            if (id !== showing.current) return;
            patchInterview({ shownProblem: saved.shownProblem });
            announce();
        } catch (e) {
            if (id !== showing.current) return;
            patchInterview({ shownProblem: shown });
            setShowError(`The candidate does not see this problem. ${errorMessage(e)}`);
        } finally {
            if (id === showing.current) setIsShowing(false);
        }
    };
    // The socket says that something changed, and the problem itself comes over HTTP
    const followsProblem = isCompany && !track;
    useEffect(() => {
        if (!isCompany) return;
        const onMessage = (event: MessageEvent) => {
            const data = JSON.parse(event.data);
            if (data.type !== "interview_state") return;
            setSaid(data);
            if (followsProblem) void refreshInterview();
        };
        socket.addEventListener("message", onMessage);
        return () => socket.removeEventListener("message", onMessage);
    }, [followsProblem, isCompany, refreshInterview, socket]);
    // A candidate is taken to a new problem at once
    const newProblem = isGivenProblem && shown ? `${shown.screen} ${shown.problemId}` : null;
    useEffect(() => {
        if (!newProblem || !shown) return;
        choose({ screen: shown.screen, problemId: null });
        setViews((all) => ({ ...all, [shown.screen]: "both" }));
        setOpenTabs((all) => ({ ...all, [shown.screen]: "Brief" }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [newProblem]);

    // Opened when first needed. After that only hidden, so nothing typed is lost and the code keeps syncing.
    const needsNotes = !waiting && (tabs.length > 1 || viewMode !== "canvas");
    const needsCode = !waiting && tabs.includes("Code");
    const [opened, setOpened] = useState({ notes: false, code: false });
    if ((needsNotes && !opened.notes) || (needsCode && !opened.code)) {
        setOpened({ notes: opened.notes || needsNotes, code: opened.code || needsCode });
    }

    // Tell the others in the room at once, instead of when they next ask
    const panelStatus = {
        ...status,
        patch: (change: Parameters<typeof patchInterview>[0]) => {
            // Only the switch sends this
            if (change.aiEnabled) aiInterview.did("on");
            patchInterview(change);
            announce();
        },
    };
    const [panel, setPanel] = useState<SidePanelName | null>(null);
    const closePanel = () => setPanel(null);
    const toggle = (name: SidePanelName) => ({ open: panel === name, onToggle: () => setPanel(panel === name ? null : name) });
    const [unread, setUnread] = useState(0);
    // The self-check and the model answer are in the panel
    const practiceDone = canUsePanel && interview.mode === "solo" && !!live?.endedAt;
    useEffect(() => { if (practiceDone) setPanel("tools"); }, [practiceDone]);
    // The question is chosen in the panel
    const needsQuestion = canUsePanel && interview.mode === "company" && !track && !interview.cancelledAt && !interview.endedAt;
    useEffect(() => { if (needsQuestion) setPanel("tools"); }, [needsQuestion]);

    // The videos beside the room make it narrower than the window, so breakpoints of the window do not fit
    const roomRef = useRef<HTMLDivElement>(null);
    const [roomWidth, setRoomWidth] = useState<"phone" | "narrow" | "wide">("wide");
    useLayoutEffect(() => {
        const room = roomRef.current!;
        const measure = () => setRoomWidth(room.clientWidth < 768 ? "phone" : room.clientWidth < 1280 ? "narrow" : "wide");
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(room);
        return () => observer.disconnect();
    }, []);
    const stacked = roomWidth === "phone";

    useEffect(() => {
        const board = boardRef.current;
        if (!board) return;
        const updateDimensions = () => {
            // Hidden while only the document shows. Keep the last size until it comes back.
            if (!board.clientWidth || !board.clientHeight) return;
            // One canvas pixel per screen pixel. Anything else is stretched and looks blurry.
            const ratio = Math.min(window.devicePixelRatio || 1, 3);
            const fit = (size: number) => Math.round(size * ratio) / ratio;
            const width = fit(board.clientWidth), height = fit(board.clientHeight);
            setDimensions((old) => old.width === width && old.height === height && old.ratio === ratio ? old : { width, height, ratio });
        };
        const observer = new ResizeObserver(updateDimensions);
        observer.observe(board);
        window.addEventListener("resize", updateDimensions); // zooming changes the ratio
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", updateDimensions);
        };
    }, []);

    const [classKind, setClassKind] = useState<ClassKind>("class");
    const [relation, setRelation] = useState<Relation>("association");
    /** A board opens clear. The look of the next shape can be chosen once someone picks a tool. */
    const [toolPicked, setToolPicked] = useState(false);
    const pickTool = (tool: Tool) => {
        setSelectedTool(tool);
        setToolPicked(true);
    };
    const [nextStyle, setNextStyle] = useState<Style>({});
    /** The shapes that are selected on the board. */
    const [chosen, setChosen] = useState<Shape[]>([]);
    const [umlTarget, setUmlTarget] = useState<UmlTarget | null>(null);
    const closeUmlEditor = useCallback(() => setUmlTarget(null), []);
    const [sequenceTarget, setSequenceTarget] = useState<SequenceTarget | null>(null);
    const drawerRef = useRef<Awaited<ReturnType<typeof initDraw>> | null>(null);
    // The classes on the board when the editor opened, offered while typing
    const boardClasses = useMemo(
        () => sequenceTarget ? drawerRef.current?.shapes().filter((s) => s.type === "class") ?? [] : [],
        [sequenceTarget]
    );

    const { getToken } = useAuth();
    const getTokenRef = useRef(getToken);
    getTokenRef.current = getToken;

    // For what follows the interview and not the screen
    const isLld = track === "LLD";
    // The server enforces this too. After the end a candidate can only look.
    const workLocked = isCandidate && (!!live?.endedAt
        || (!!interview.workLocksAt && Date.parse(interview.workLocksAt) <= Date.now()));
    /** Somebody shared the board with them to look at. */
    const viewOnly = access?.canEdit === false;
    const locked = workLocked || viewOnly;
    const [sharing, setSharing] = useState(false);
    // A company interview has invitations. There, and as a guest on an older board, the address is all there is to share.
    const canShare = access && (interview ? interview.mode === "solo" : status.refused) && access.role !== "GUEST";
    // With our own video nobody needs to share this window
    const call = useRoomCall();
    const callView = useCallView(!!interview, isCandidate && interview.mode === "company" && (!call.available || call.external));
    // A shared screen is always light
    const { resolvedTheme } = useTheme();
    const light = callView.on || resolvedTheme === "light";
    /** Color of the board, or null to follow the theme. Then exports and slides are on white. */
    const [sheet, setSheet] = useState<string | null>(null);
    const sheetColor = sheet ?? (light ? LIGHT_SHEET : DARK_SHEET);
    const pictureColor = sheet ?? "#ffffff";
    // It would do the candidate's work, also when the interviewer turned the AI interviewer on
    const noAssistant = isGivenProblem;
    const [diagramText, setDiagramText] = useState("");
    const [codeText, setCodeText] = useState("");

    // For the AI interviewer. It is read only while a call with it runs, so none of this draws the room again.
    const seen = useRef({ shapes: [] as Shape[], version: 0, notes: null as string | null, openFile: null as string | null });
    /** The design screen that was open last. They still talk about the same design when they go to the board. */
    const designScreen = useRef<"hld" | "lld" | null>(null);
    if (screen === "hld" || screen === "lld") designScreen.current = screen;
    /** When the interviewer takes a problem away, the AI goes on with it. */
    const lastShown = useRef(shown);
    if (shown) lastShown.current = shown;
    const work = useRef<() => RoomWork>(null!);
    work.current = () => {
        const round = track || isCompany ? null : designScreen.current;
        const own = round && problems[round] ? { screen: round, problemId: problems[round] } : null;
        return {
            ...seen.current,
            round,
            stage: live && interview ? { ...live, name: track ? stagesFor(track).find((s) => s.id === live.stage)?.label ?? null : null } : null,
            code: codeText,
            problem: track ? interviewProblem(track, interview) : shownProblem(isCompany ? lastShown.current : own),
        };
    };
    const getWork = useCallback(() => work.current(), []);
    const getPicture = useCallback(async () => await drawerRef.current?.smallPicture() ?? null, []);

    // The socket says that something changed. The text of a follow-up comes over HTTP.
    const outdated = !!live && !!interview
        && (live.revealedHints !== interview.revealedHints || live.aiEnabled !== interview.aiEnabled || !live.aiPaused !== !interview.aiPaused
            || !live.startedAt !== !interview.startedAt || !live.endedAt !== !interview.endedAt);
    useEffect(() => {
        if (outdated) void refreshInterview();
    }, [outdated, refreshInterview]);

    // Marks the Brief tab when a requirement appears while another tab is open
    const followUpsShown = interview?.followUps.length ?? 0;
    const [followUpsSeen, setFollowUpsSeen] = useState(0);
    const briefOpen = tab === "Brief" && viewMode !== "canvas";
    useEffect(() => {
        if (briefOpen) setFollowUpsSeen(followUpsShown);
    }, [briefOpen, followUpsShown]);

    const inInterview = !!interview;
    const [helpOpen, setHelpOpen] = useState(false);
    const showView = useRef((_: PanelView) => {});
    showView.current = (view) => {
        if (view === "Board") return setViewMode("canvas");
        if (view === "Split") return setViewMode("both");
        if (waiting || !tabs.includes(view)) return;
        setTab(view);
        if (viewMode === "canvas") setViewMode("both");
    };

    const pickToolRef = useRef(pickTool);
    pickToolRef.current = pickTool;
    const toggleIcons = useRef(() => {});
    toggleIcons.current = () => {
        if (locked) return;
        if (viewMode === "document") {
            setViewMode("both");
            setPanel("icons");
        } else toggle("icons").onToggle();
    };

    const workspaceRef = useRef<HTMLDivElement>(null);
    const resizeSplit = (percent: number) => setSplitRatio(Math.max(SPLIT.min, Math.min(SPLIT.max, percent)));

    useEffect(() => {
        if (drawerRef.current) {
            drawerRef.current.updateTool(selectedTool);
        }
    }, [selectedTool]);

    useEffect(() => {
        const press = (e: KeyboardEvent) => {
            const shortcut = shortcutFor(e, isTyping(document.activeElement));
            // Panels keep their keys from reaching the board. Only switching panels works everywhere.
            if (!shortcut || ("view" in shortcut) !== (e.eventPhase === Event.CAPTURING_PHASE)) return;
            const board = drawerRef.current;
            if ("view" in shortcut) showView.current(shortcut.view);
            else if ("tool" in shortcut) pickToolRef.current(shortcut.tool);
            else if (shortcut.action === "undo") board?.undo();
            else if (shortcut.action === "redo") board?.redo();
            else if (shortcut.action === "fit") board?.fitToBoard();
            else if (shortcut.action === "help") setHelpOpen(true);
            else if (shortcut.action === "icons") toggleIcons.current();
            // Moving the board by accident would confuse people watching a shared screen
            else if (inInterview) setSelectedTool("select");
            else board?.resetView();
            e.preventDefault();
        };
        window.addEventListener("keydown", press, true);
        window.addEventListener("keydown", press);
        return () => {
            window.removeEventListener("keydown", press, true);
            window.removeEventListener("keydown", press);
        };
    }, [inInterview]);

    useEffect(() => {
        if (drawerRef.current) {
            drawerRef.current.updateColor(selectedColor);
        }
    }, [selectedColor]);

    useEffect(() => {
        drawerRef.current?.updateStyle(nextStyle);
    }, [nextStyle]);

    useEffect(() => {
        drawerRef.current?.updateClassKind(classKind);
        drawerRef.current?.updateRelation(relation);
    }, [classKind, relation]);

    // Read when the board is set up, which must not happen again because of a new color
    const colorsRef = useRef([sheetColor, pictureColor] as const);
    colorsRef.current = [sheetColor, pictureColor];
    useEffect(() => {
        drawerRef.current?.updateBackgroundColor(sheetColor, pictureColor);
    }, [sheetColor, pictureColor]);

    const togglePointers = () => {
        const hidden = !pointersHidden;
        setPointersHidden(hidden);
        savePointersHidden(hidden);
        drawerRef.current?.hidePointers(hidden);
    };

    const lockedRef = useRef(locked);
    lockedRef.current = locked;
    useEffect(() => {
        drawerRef.current?.setReadOnly(locked);
        if (locked) {
            setUmlTarget(null);
            setSequenceTarget(null);
            setPanel((open) => open === "icons" ? null : open);
        }
        // Taking a picture for a slide needs a tool
        if (viewOnly) setPanel((open) => open === "slides" ? null : open);
    }, [locked, viewOnly]);

    const [slides, setSlides] = useState<Slide[]>([]);
    const handleCapture = (captured: Omit<Slide, "id">) => {
        setSlides(prev => [...prev, { id: Math.random().toString(36), ...captured }]);
    };
    useEffect(() => {
        if (panel !== "slides") setSelectedTool((tool) => tool === "ppt-capture" ? "select" : tool);
    }, [panel]);

    /** How many pictures were not in the last export. */
    const [missingPictures, setMissingPictures] = useState(0);
    const handleExport = async (format: "png" | "pdf") => {
        const board = await drawerRef.current?.picture();
        if (!board) return;
        const { address: picture, missing } = board;
        setMissingPictures(missing);
        const name = `quickdraw-board-${Date.now()}.${format}`;
        if (format === "png") {
            const link = document.createElement("a");
            link.download = name;
            link.href = picture;
            link.click();
            return;
        }
        const { width, height } = dimensions;
        const { default: JsPdf } = await import("jspdf");
        const pdf = new JsPdf(width > height ? "l" : "p", "px", [width, height]);
        pdf.addImage(picture, "PNG", 0, 0, width, height, undefined, "FAST");
        pdf.save(name);
    };

    // Changing the size clears the canvas. Draw it again before anyone sees that.
    useLayoutEffect(() => {
        drawerRef.current?.redraw();
    }, [dimensions]);

    const measured = dimensions.width > 0;
    useEffect(() => {
        if (canvasRef.current && measured && token) {
            let closed = false;
            const setup = async () => {
                const drawer = await initDraw(
                    canvasRef.current!, 
                    roomId, 
                    socket, 
                    selectedTool, 
                    token, 
                    (scale) => setZoom(scale),
                    colorsRef.current[0],
                    handleCapture, // Pass capture callback
                    // A double click asks twice. The second must not reset what was typed.
                    (target) => "clientX" in target
                        ? setUmlTarget(prev => prev?.shape.id === target.shape.id ? prev : target)
                        : setSequenceTarget(prev => prev?.shape.id === target.shape.id ? prev : target),
                    {
                        getToken: () => getTokenRef.current(),
                        onShapes: (shapes) => {
                            Object.assign(seen.current, { shapes, version: seen.current.version + 1 });
                            setDiagramText(diagramToText(shapes));
                        },
                        pointerLayer: pointerLayerRef.current,
                        onOthers: setOthers,
                        onChosen: setChosen,
                    }
                );
                if (closed) {
                    drawer?.cleanup();
                } else if (drawer) {
                    drawerRef.current = drawer;
                    drawer.updateTool(selectedTool);
                    drawer.updateColor(selectedColor);
                    drawer.updateStyle(nextStyle);
                    drawer.updateClassKind(classKind);
                    drawer.updateRelation(relation);
                    drawer.updateBackgroundColor(...colorsRef.current);
                    drawer.setReadOnly(lockedRef.current);
                    drawer.hidePointers(pointersHiddenRef.current);
                }
            };
            setup();
            
            return () => {
                closed = true;
                if (drawerRef.current) {
                    drawerRef.current.cleanup();
                    drawerRef.current = null;
                }
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
        // Loaded again when the owner changes what this person may do: the server refused what was still on its way
    }, [canvasRef, roomId, socket, measured, token, viewOnly]); 

    const pictures = usePictureUpload(roomId, getToken, (picture, { width, height }) => {
        const board = drawerRef.current;
        if (!board || locked) return false;
        const { x, y, scale } = board.camera;
        // In the middle of what the board shows, and not larger than that
        const smaller = Math.min(1, 500 / scale / Math.max(width, height, 1));
        const w = width * smaller, h = height * smaller;
        return board.insertImage(picture, (dimensions.width / 2 - x) / scale - w / 2, (dimensions.height / 2 - y) / scale - h / 2, w, h);
    });
    const [pictureTooLarge, setPictureTooLarge] = useState(false);
    const handleImageUpload = (file: File) => {
        // The store refuses it, and so does the drawing server when the picture is inside the drawing
        const tooLarge = file.size > MAX_PICTURE_BYTES;
        setPictureTooLarge(tooLarge);
        if (tooLarge) return;
        void pictures.add(file);
    };

    const addIcon = (icon: Pick<BoardIcon, "name" | "path" | "line">, at?: { clientX: number; clientY: number }) => {
        if (!drawerRef.current?.insertIcon(icon, at)) return;
        // So that it can be moved at once
        setSelectedTool("select");
        const board = canvasRef.current!.getBoundingClientRect(), panelWidth = 344;
        const middle = board.left + board.width / 2;
        // In a narrow room the panel lies over the board. Show what was added if it is under it.
        if (roomWidth !== "wide" && middle + 60 > roomRef.current!.getBoundingClientRect().right - panelWidth) closePanel();
    };

    /** Where an editor may open over the board. */
    const boardArea = () => {
        const board = canvasRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        return { left: board.left + 8, top: board.top + 8, right: board.right - 8, bottom: board.bottom - 8 };
    };

    const keepSequenceVisible = (id: string) => {
        const area = boardArea();
        drawerRef.current?.showAbove(id, area.bottom - SEQUENCE_EDITOR_GAP - Math.min(SEQUENCE_EDITOR_HEIGHT, (area.bottom - area.top) * 0.4));
    };
    useEffect(() => {
        if (sequenceTarget) keepSequenceVisible(sequenceTarget.shape.id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sequenceTarget]);

    const panelOf = (name: TextTab) => ({
        id: `panel-${name}`,
        hidden: tab !== name,
        className: "h-full",
        ...(tabs.length > 1 && { role: "tabpanel", "aria-labelledby": `tab-${name}` }),
    });

    // In a company interview the question can change until the start, and a tab that has not heard of it would
    // write the old brief back. `startedAt` comes in the same answer as `problemId`, so then it is the right one.
    // Not `live`, which the socket tells first.
    const briefInNotes = track === "HLD" && (interview?.mode === "solo" || interview?.startedAt) ? interview?.problemId ?? undefined : undefined;

    const problem = interview?.question ?? LLD_PROBLEMS.find((p) => p.id === interview?.problemId);

    return (
        // The editors that open over the board are added to #room, so they get its colors too
        <div
            ref={roomRef}
            id="room"
            data-width={roomWidth}
            data-theme={callView.on ? "light" : undefined}
            style={{ "--call-zoom": callView.on ? callView.size / 16 : undefined } as React.CSSProperties}
            className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-board text-paper"
        >
            {callView.on && <PointerRing />}
            {live && interview && (
                <StageBar live={live} track={interview.track} roundMinutes={interview.roundMinutes} canControl={canUsePanel} cancelled={!!interview.cancelledAt} onPause={setPaused}
                    onStage={(stage, minutes) => {
                        // Without a connection the press does nothing
                        if (stage !== "DONE" && socket.readyState === WebSocket.OPEN) aiInterview.did("start");
                        setStage(stage, minutes);
                    }}
                    confirmStart={interview.mode === "company"} locked={workLocked} callView={callView}
                    reveal={canUsePanel && (
                        <RevealButton
                            roomId={roomId}
                            interview={interview}
                            refresh={refreshInterview}
                            onRevealed={(change) => {
                                panelStatus.patch(change);
                                // Show it to whoever clicked
                                setTab("Brief");
                                if (viewMode === "canvas") setViewMode("both");
                            }}
                        />
                    )}
                    tools={canUsePanel ? { label: panelTitle(interview.mode), ...toggle("tools") } : undefined}
                />
            )}
            {viewOnly && (
                <p role="status" className="flex shrink-0 items-center gap-2 border-b border-line bg-raised px-3 py-1.5 text-[13px]">
                    <Eye className="h-4 w-4 shrink-0" aria-hidden />You can only look at this board. To change something, ask its owner.
                </p>
            )}
            {canSwitch && <ScreenBar screen={screen} onScreen={switchScreen} />}
            {details && interview && !live?.endedAt && <RequirementStrip key={String(waiting)} followUps={interview.followUps} large={callView.on} />}

            <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
                <RoomRail
                    view={viewMode}
                    onView={setViewMode}
                    textLabel={textName(tabs)}
                    onHelp={() => setHelpOpen(true)}
                    themed={!callView.on}
                    boards={status.refused}
                    onShare={canShare ? () => setSharing(true) : undefined}
                    // In call view only the AI call goes away from sight, so a running one is not cut off
                    ai={<div className={(callView.on && !aiInterview.runs) || viewOnly ? "hidden" : "contents"}>
                        <VoiceInterviewer
                            roomId={roomId}
                            interview={isCompany ? {
                                role: canUsePanel ? "interviewer" : "candidate",
                                runs: aiInterview.runs,
                                joins: aiInterview.joins,
                                onJoined: aiInterview.onJoined,
                                isPaused: live?.aiPaused ?? interview.aiPaused,
                                onPause: (aiPaused) => panelStatus.patch({ aiPaused }),
                            } : undefined}
                            offered={aiFits(track, screen)}
                            // In an interview the AI looks at the work of the candidate
                            getWork={isCompany && !isCandidate ? undefined : getWork}
                            getPicture={getPicture}
                        />
                    </div>}
                    talk={<>
                        {/* People watching a shared screen should not read the chat */}
                        {!callView.on && <button type="button" title="Toggle Room Chat" aria-pressed={panel === "chat"} onClick={toggle("chat").onToggle} className="rm-rail-item">
                            <MessageSquare />Chat{unread > 0 && <span className="rm-badge" aria-label={`${unread} new`}>{unread}</span>}
                        </button>}
                        <CallButton />
                        {!(live && interview) && <Timer />}
                    </>}
                />

                {/* The text and the board. One above the other on a phone. */}
                <div ref={workspaceRef} className={`flex min-h-0 min-w-0 flex-1 ${stacked ? "flex-col" : "flex-row"}`}>
                    {/* Hidden, not removed, and the same parts in every screen, so switching loses nothing */}
                    <div
                        style={{ width: viewMode === "both" && !stacked ? `${splitRatio}%` : "100%" }}
                        className={`min-h-0 min-w-0 shrink-0 overflow-hidden ${
                            viewMode === "canvas" ? "hidden" : viewMode === "both" && stacked ? "h-1/2 border-b border-line" : "h-full"}`}
                    >
                        {waiting ? <WaitingPanel interview={interview} /> : (
                            <div className="flex h-full flex-col">
                                {tabs.length > 1 && (
                                    <div role="tablist" aria-label={track ? "Interview" : "Beside the board"} className="rm-bar">
                                        {tabs.map((name, i) => (
                                            <button
                                                key={name}
                                                type="button"
                                                role="tab"
                                                id={`tab-${name}`}
                                                aria-selected={tab === name}
                                                aria-controls={`panel-${name}`}
                                                tabIndex={tab === name ? 0 : -1}
                                                onClick={() => setTab(name)}
                                                onKeyDown={(e) => {
                                                    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? tabs.length - 1 : 0;
                                                    if (!step) return;
                                                    const target = tabs[(i + step) % tabs.length]!;
                                                    setTab(target);
                                                    document.getElementById(`tab-${target}`)?.focus();
                                                }}
                                                className="rm-tab !h-9"
                                            >
                                                {tabLabel(name, !!track)}
                                                {name === "Brief" && followUpsShown > followUpsSeen && (
                                                    <span className="bg-marigold px-1.5 py-0.5 text-xs text-board">New</span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {/* The board listens on window for Ctrl+Z, Delete and Space */}
                                <div className="min-h-0 flex-1" onKeyDown={(e) => e.stopPropagation()}>
                                    <div {...panelOf("Brief")}>
                                        {tabs.includes("Brief") && (track
                                            ? <BriefPanel problem={problem} followUps={interview!.followUps} />
                                            : <ProblemPanel
                                                round={screen as Round}
                                                problemId={choice.problemId}
                                                canShare={!isCompany}
                                                fixed={isGivenProblem}
                                                note={isCompany ? interview.startedAt ? "The candidate sees the problem you choose here." : "The candidate sees the problem you choose here as soon as the interview starts." : undefined}
                                                error={showError}
                                                markOf={keepsProgress ? markOf : undefined}
                                                onProblem={(problemId) => isCompany ? void showProblem(problemId) : choose({ screen, problemId })}
                                                onNotes={() => {
                                                    setTab("Notes");
                                                    // The button that was pressed is gone
                                                    document.getElementById("tab-Notes")?.focus();
                                                }}
                                            />)}
                                    </div>
                                    <div {...panelOf("Notes")}>
                                        {opened.notes && (
                                            <DocumentEditor
                                                key={`${roomId}:${viewOnly}`}
                                                roomId={roomId}
                                                problemId={briefInNotes}
                                                readOnly={locked}
                                                tabbed={tabs.length > 1}
                                                template={isLldScreen ? NOTE_HEADINGS : undefined}
                                                onText={(notes) => { seen.current.notes = notes; }}
                                            />
                                        )}
                                    </div>
                                    <div {...panelOf("Code")}>
                                        {/* A new copy on locking or unlocking shows exactly what the server has */}
                                        {opened.code && (
                                            <CodeEditor key={String(locked)} readOnly={locked} run={onDsa ? { problemId: choice.problemId, onSubmitted: keepsProgress ? saveProgress : undefined } : undefined} textSize={callView.on ? callView.size : undefined} roomId={roomId} socket={socket} userName={user?.fullName || user?.username || myUserInfo.name} onCodeChange={setCodeText} onFileChange={(file) => { seen.current.openFile = file?.name ?? null; }}
                                                outline={isLldScreen ? (language) => diagramToCode(drawerRef.current?.shapes() ?? [], language) : undefined} />
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {viewMode === "both" && !stacked && (
                        <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Width of the text"
                            aria-valuemin={SPLIT.min}
                            aria-valuemax={SPLIT.max}
                            aria-valuenow={Math.round(splitRatio)}
                            tabIndex={0}
                            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                            onPointerMove={(e) => {
                                const space = workspaceRef.current?.getBoundingClientRect();
                                if (space && e.currentTarget.hasPointerCapture(e.pointerId)) resizeSplit(((e.clientX - space.left) / space.width) * 100);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "ArrowLeft") resizeSplit(splitRatio - 5);
                                else if (e.key === "ArrowRight") resizeSplit(splitRatio + 5);
                            }}
                            className="w-[7px] shrink-0 cursor-col-resize touch-none select-none border-x border-line bg-board hover:bg-accent focus-visible:bg-accent focus-visible:outline-none active:bg-accent"
                        />
                    )}

                    {/* Hidden, not removed, so the zoom and undo history survive. */}
                    <div className={`min-h-0 min-w-0 flex-1 flex-col ${viewMode === "document" ? "hidden" : "flex"}`}>
                        <BoardBar
                            zoom={zoom}
                            locked={locked}
                            compact={dimensions.width < 700}
                            sheet={sheet}
                            onSheet={setSheet}
                            onUndo={() => drawerRef.current?.undo()}
                            onRedo={() => drawerRef.current?.redo()}
                            onResetView={() => drawerRef.current?.resetView()}
                            onFit={() => drawerRef.current?.fitToBoard()}
                            onImage={handleImageUpload}
                            onExport={handleExport}
                            pointers={others > 0 ? { hidden: pointersHidden, onToggle: togglePointers } : undefined}
                            icons={locked ? undefined : toggle("icons")}
                            assistant={callView.on || noAssistant ? undefined : toggle("assistant")}
                            slides={callView.on || viewOnly ? undefined : toggle("slides")}
                        />
                        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                            {!locked && <Toolbar selectedTool={selectedTool} onSelect={pickTool} selectedColor={selectedColor} onColorSelect={setSelectedColor} sheet={sheetColor} />}
                            <div ref={boardRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
                                <canvas
                                    ref={canvasRef}
                                    width={Math.round(dimensions.width * dimensions.ratio)}
                                    height={Math.round(dimensions.height * dimensions.ratio)}
                                    style={{ width: dimensions.width, height: dimensions.height }}
                                    className="absolute left-0 top-0"
                                    onDragOver={(e) => { if (!locked && e.dataTransfer.types.includes(ICON_DRAG)) e.preventDefault(); }}
                                    onDrop={(e) => {
                                        const dragged = e.dataTransfer.getData(ICON_DRAG);
                                        if (!dragged) return;
                                        e.preventDefault();
                                        try { addIcon(JSON.parse(dragged), e); } catch { /* not one of ours */ }
                                    }}
                                ></canvas>
                                <div ref={pointerLayerRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
                                {!umlTarget && !locked && (selectedTool === "class" || selectedTool === "connector") && (
                                    <UmlOptions tool={selectedTool} classKind={classKind} onClassKind={setClassKind} relation={relation} onRelation={setRelation} />
                                )}
                                {!locked && !umlTarget && (selectedTool === "select"
                                    ? chosen.some((s) => stylesOf(s.type).length > 0) && (
                                        <StyleBar shapes={chosen} onChange={(change) => drawerRef.current?.restyleChosen(change)} />
                                    )
                                    : toolPicked && stylesOf(selectedTool).length > 0 && (
                                        <StyleBar
                                            shapes={[{ ...nextStyle, type: selectedTool }]}
                                            onChange={(change) => setNextStyle((style) => ({ ...style, ...change }))}
                                            hint={selectedTool === "arrow" ? <>Start or end on a shape to join the arrow to it. <span className="[@media(pointer:coarse)]:hidden">Hold Alt to keep it loose.</span> Double-click an arrow to write on it.</>
                                                : selectedTool === "rect" || selectedTool === "circle" ? "Double-click a shape to write in it." : undefined}
                                        />
                                    ))}
                            </div>
                        </div>

                        {umlTarget && (
                            <UmlEditor
                                key={umlTarget.shape.id}
                                target={umlTarget}
                                area={boardArea()}
                                onSave={(id, content) => drawerRef.current?.updateUml(id, content) ?? false}
                                onDelete={(id) => drawerRef.current?.deleteShape(id)}
                                onClose={closeUmlEditor}
                            />
                        )}
                        {sequenceTarget && (
                            <SequenceEditor
                                key={sequenceTarget.shape.id}
                                shape={sequenceTarget.shape}
                                classes={boardClasses}
                                area={boardArea()}
                                onChange={(id, content) => {
                                    const saved = drawerRef.current?.updateSequence(id, content) ?? false;
                                    keepSequenceVisible(id);
                                    return saved;
                                }}
                                onDelete={(id) => drawerRef.current?.deleteShape(id)}
                                onClose={() => {
                                    const shape = drawerRef.current?.shapes().find((s) => s.id === sequenceTarget.shape.id);
                                    // Opened by mistake, so leave nothing behind
                                    if (shape?.type === "sequence" && !shape.text.trim() && !shape.title.trim()) drawerRef.current?.deleteShape(shape.id);
                                    setSequenceTarget(null);
                                    setSelectedTool("select");
                                }}
                            />
                        )}
                    </div>
                </div>

                <IconPanel open={panel === "icons" && !locked} onClose={closePanel} onPick={(icon) => addIcon(icon)} />
                <AssistantPanel isOpen={panel === "assistant" && !callView.on && !noAssistant} board={diagramText} onClose={closePanel} />
                <PPTBuilder
                    isOpen={panel === "slides" && !callView.on}
                    onClose={closePanel}
                    capturing={selectedTool === "ppt-capture"}
                    onCaptureRequest={() => setSelectedTool(selectedTool === "ppt-capture" ? "select" : "ppt-capture")}
                    slides={slides}
                    onDeleteSlide={(id) => setSlides(prev => prev.filter(s => s.id !== id))}
                />
                <ChatSidebar isOpen={panel === "chat" && !callView.on} onClose={closePanel} roomId={roomId} socket={socket} userId={myUserInfo.userId} onUnread={setUnread} />
                <InterviewerPanel roomId={roomId} status={panelStatus} live={live} open={panel === "tools"} onClose={closePanel} {...(isLld && { diagramText, codeText })} />
                <NoticeArea />
                {pictureTooLarge && (
                    <Notice role="alert">
                        This picture is too large. The largest is {MAX_PICTURE_BYTES / 1_000_000} MB.
                        <button type="button" className="rm-btn" onClick={() => setPictureTooLarge(false)}>Close</button>
                    </Notice>
                )}
                {missingPictures > 0 && (
                    <Notice role="alert">
                        {missingPictures === 1 ? "One picture" : `${missingPictures} pictures`} on the board could not be loaded, so the file does not have {missingPictures === 1 ? "it" : "them"}.
                        <button type="button" className="rm-btn" onClick={() => setMissingPictures(0)}>Close</button>
                    </Notice>
                )}
                {pictures.uploads.map((upload) => upload.error === null
                    ? <Notice key={upload.id}>Adding {upload.file.name}…</Notice>
                    : (
                        <Notice key={upload.id} role="alert">
                            {upload.file.name} is not on the board. {upload.error}
                            <button type="button" className="rm-btn" onClick={() => pictures.retry(upload)}>Try again</button>
                            <button type="button" className="rm-btn" onClick={() => pictures.forget(upload.id)}>Close</button>
                        </Notice>
                    ))}
            </div>
            {sharing && access && <ShareDialog access={access} practice={!!interview} onChanged={() => socket.send(JSON.stringify({ type: "sharing_changed", roomId }))} onClose={() => setSharing(false)} />}
            {helpOpen && <ShortcutHelp interview={inInterview} panels={viewKeys(waiting ? [] : tabs).map(({ view, key }) => [view === "Board" || view === "Split" ? view : tabLabel(view, !!track), key])} onClose={() => setHelpOpen(false)} />}
        </div>
    );
}
