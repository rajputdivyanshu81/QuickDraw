"use client";
import {useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo} from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuth } from "@clerk/nextjs";
import { MessageSquare } from "lucide-react";
import { initDraw, type SequenceTarget, type UmlTarget } from "@/draw";
import { DARK_SHEET, LIGHT_SHEET } from "@/draw/ink";
import type { ClassKind, Relation } from "@/draw/uml";
import { AssistantPanel } from "./AssistantPanel";
import { BoardBar } from "./BoardBar";
import { ChatSidebar } from "./ChatSidebar";
import { DocumentEditor } from "./DocumentEditor";
import { NoticeArea } from "./Notice";
import { PPTBuilder, type Slide } from "./PPTBuilder";
import { RoomRail, type RoomView } from "./RoomRail";
import { Timer } from "./Timer";
import { Toolbar, type Tool } from "./Toolbar";
import { VoiceChat } from "./VoiceChat";
import { VoiceInterviewer } from "./VoiceInterviewer";
import { MARGIN as SEQUENCE_EDITOR_GAP, MAX_HEIGHT as SEQUENCE_EDITOR_HEIGHT, SequenceEditor } from "./SequenceEditor";
import { UmlEditor } from "./UmlEditor";
import { UmlOptions } from "./UmlOptions";
import { BriefPanel } from "./interview/BriefPanel";
import { RevealButton } from "./interview/FollowUps";
import { InterviewerPanel, panelTitle } from "./interview/InterviewerPanel";
import { RequirementStrip } from "./interview/RequirementStrip";
import { StageBar } from "./interview/StageBar";
import { WaitingPanel } from "./interview/WaitingPanel";
import type { InterviewStatus } from "@/hooks/useInterviews";
import { useInterviewStage } from "@/hooks/useInterviewStage";
import { canControl } from "@/lib/interviews-api";
import { diagramToCode } from "@/lib/diagram-to-code";
import { diagramToText } from "@/lib/diagram-to-text";
import { isTyping, shortcutFor, type PanelView } from "@/lib/shortcuts";
import { ShortcutHelp } from "./ShortcutHelp";
import { PointerRing } from "./PointerRing";
import { useCallView } from "@/hooks/useCallView";
import { LLD_PROBLEMS } from "@/config/lld-problems";

const CodeEditor = dynamic(() => import("./CodeEditor").then((m) => m.CodeEditor), {
    ssr: false,
    loading: () => <p className="p-4 text-muted">Loading code...</p>,
});

/** The panels at the right. Only one is open at a time, so the board keeps its room. */
type SidePanelName = "tools" | "chat" | "slides" | "assistant";
/** The smallest and largest part of the width that the text can take, in percent. */
const SPLIT = { min: 20, max: 80 };

const NOTE_HEADINGS = ["In scope", "Out of scope", "Rules and assumptions", "Errors and edge cases", "Scenarios to check"] as const;
const LLD_TABS = ["Brief", "Notes", "Code"] as const;

export function Canvas({
    roomId,
    socket,
    token,
    interviewStatus: status
    }: {
    socket: WebSocket;
    roomId: string;
    token: string;
    interviewStatus: InterviewStatus;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const boardRef = useRef<HTMLDivElement>(null);
    const [selectedTool, setSelectedTool] = useState<Tool>("rect");
    const [selectedColor, setSelectedColor] = useState<string>("black");
    const [zoom, setZoom] = useState<number>(1);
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

    const searchParams = useSearchParams();
    const problemId = searchParams.get("problemId");

    const [viewMode, setViewMode] = useState<RoomView>(problemId || status.details?.interview.track ? "both" : "canvas");
    const [dimensions, setDimensions] = useState({ width: 0, height: 0, ratio: 1 });
    const [splitRatio, setSplitRatio] = useState(50);

    // Ordinary rooms have no interview, so all of this stays empty for them.
    const { details, refresh: refreshInterview, patch: patchInterview } = status;
    const interview = details?.interview;
    const { live, setStage, setPaused, announce } = useInterviewStage(roomId, socket, interview);
    // Tell the others in the room at once, instead of when they next ask
    const panelStatus = {
        ...status,
        patch: (change: Parameters<typeof patchInterview>[0]) => {
            patchInterview(change);
            announce();
        },
    };
    const [panel, setPanel] = useState<SidePanelName | null>(null);
    const closePanel = () => setPanel(null);
    const toggle = (name: SidePanelName) => ({ open: panel === name, onToggle: () => setPanel(panel === name ? null : name) });
    const [unread, setUnread] = useState(0);
    const canUsePanel = !!interview && canControl(interview.role);
    // The self-check and the model answer are in the panel
    const practiceDone = canUsePanel && interview.mode === "solo" && !!live?.endedAt;
    useEffect(() => { if (practiceDone) setPanel("tools"); }, [practiceDone]);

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

    const isLld = interview?.track === "LLD";
    const [tab, setTab] = useState<(typeof LLD_TABS)[number]>("Brief");
    // The server enforces both. A candidate sees nothing of the problem before the start
    // and can only look after the end.
    const isCandidate = interview?.role === "CANDIDATE";
    const waiting = isCandidate && !interview.startedAt;
    const locked = isCandidate && (!!live?.endedAt
        || (!!interview.workLocksAt && Date.parse(interview.workLocksAt) <= Date.now()));
    const aiEnabled = live?.aiEnabled ?? interview?.aiEnabled ?? false;
    const callView = useCallView(!!interview, isCandidate && interview.mode === "company");
    // A shared screen is always light
    const { resolvedTheme } = useTheme();
    const light = callView.on || resolvedTheme === "light";
    /** Color of the board, or null to follow the theme. Then exports and slides are on white. */
    const [sheet, setSheet] = useState<string | null>(null);
    const sheetColor = sheet ?? (light ? LIGHT_SHEET : DARK_SHEET);
    const pictureColor = sheet ?? "#ffffff";
    // No typing to the AI in an interview where the interviewer left it off
    const noAi = isCandidate && interview.mode === "company" && !aiEnabled;
    const [diagramText, setDiagramText] = useState("");
    const [codeText, setCodeText] = useState("");

    // The socket says that something changed. The text of a follow-up comes over HTTP.
    const outdated = !!live && !!interview
        && (live.revealedHints !== interview.revealedHints || live.aiEnabled !== interview.aiEnabled
            || !live.startedAt !== !interview.startedAt || !live.endedAt !== !interview.endedAt);
    useEffect(() => {
        if (outdated) void refreshInterview();
    }, [outdated, refreshInterview]);

    // An interview starts with the brief beside the board
    const interviewTrack = interview?.track;
    useEffect(() => {
        if (interviewTrack) setViewMode("both");
    }, [interviewTrack]);

    // Marks the Brief tab when a requirement appears while another tab is open
    const followUpsShown = interview?.followUps.length ?? 0;
    const [followUpsSeen, setFollowUpsSeen] = useState(0);
    const briefOpen = tab === "Brief" && viewMode !== "canvas";
    useEffect(() => {
        if (briefOpen) setFollowUpsSeen(followUpsShown);
    }, [briefOpen, followUpsShown]);

    const inInterview = !!interviewTrack;
    const [helpOpen, setHelpOpen] = useState(false);
    const showView = useRef((_: PanelView) => {});
    showView.current = (view) => {
        if (view === "Board") return setViewMode("canvas");
        if (view === "Split") return setViewMode("both");
        // Ordinary rooms and system design have one document instead of tabs
        if (isLld) setTab(view);
        else if (view !== "Notes") return;
        if (viewMode === "canvas") setViewMode("both");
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
            else if ("tool" in shortcut) setSelectedTool(shortcut.tool);
            else if (shortcut.action === "undo") board?.undo();
            else if (shortcut.action === "redo") board?.redo();
            else if (shortcut.action === "fit") board?.fitToBoard();
            else if (shortcut.action === "help") setHelpOpen(true);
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
        drawerRef.current?.updateClassKind(classKind);
        drawerRef.current?.updateRelation(relation);
    }, [classKind, relation]);

    // Read when the board is set up, which must not happen again because of a new color
    const colorsRef = useRef([sheetColor, pictureColor] as const);
    colorsRef.current = [sheetColor, pictureColor];
    useEffect(() => {
        drawerRef.current?.updateBackgroundColor(sheetColor, pictureColor);
    }, [sheetColor, pictureColor]);

    const lockedRef = useRef(locked);
    lockedRef.current = locked;
    useEffect(() => {
        drawerRef.current?.setReadOnly(locked);
        if (locked) {
            setUmlTarget(null);
            setSequenceTarget(null);
        }
    }, [locked]);

    const [slides, setSlides] = useState<Slide[]>([]);
    const handleCapture = (captured: Omit<Slide, "id">) => {
        setSlides(prev => [...prev, { id: Math.random().toString(36), ...captured }]);
    };
    useEffect(() => {
        if (panel !== "slides") setSelectedTool((tool) => tool === "ppt-capture" ? "select" : tool);
    }, [panel]);

    const handleExport = async (format: "png" | "pdf") => {
        const picture = drawerRef.current?.picture();
        if (!picture) return;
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
                        onShapes: (shapes) => setDiagramText(diagramToText(shapes)),
                    }
                );
                if (closed) {
                    drawer?.cleanup();
                } else if (drawer) {
                    drawerRef.current = drawer;
                    drawer.updateTool(selectedTool);
                    drawer.updateColor(selectedColor);
                    drawer.updateClassKind(classKind);
                    drawer.updateRelation(relation);
                    drawer.updateBackgroundColor(...colorsRef.current);
                    drawer.setReadOnly(lockedRef.current);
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
    }, [canvasRef, roomId, socket, measured, token]); 

    const handleImageUpload = (file: File) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target?.result as string;
            const img = new Image();
            img.onload = () => {
                if (!drawerRef.current || !drawerRef.current.camera) {
                    console.error("Camera state not available");
                    return;
                }
                
                const { x: camX, y: camY, scale } = drawerRef.current.camera;
                
                // The middle of what the board shows
                const centerX = (dimensions.width / 2 - camX) / scale;
                const centerY = (dimensions.height / 2 - camY) / scale;
                
                // Scale image if too large
                let width = img.width;
                let height = img.height;
                const maxDim = 500 / scale; // Adjust max size based on zoom
                if (width > maxDim || height > maxDim) {
                    const ratio = Math.min(maxDim / width, maxDim / height);
                    width *= ratio;
                    height *= ratio;
                }

                drawerRef.current.insertImage(dataUrl, centerX - width/2, centerY - height/2, width, height);
            };
            img.src = dataUrl;
        };
        reader.readAsDataURL(file);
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

    const problem = interview?.question ?? LLD_PROBLEMS.find((p) => p.id === interview?.problemId);

    return (
        // The editors that open over the board are added to #room, so they get its colors too
        <div
            id="room"
            data-theme={callView.on ? "light" : undefined}
            style={{ "--call-zoom": callView.on ? callView.size / 16 : undefined } as React.CSSProperties}
            className="flex h-dvh w-screen flex-col overflow-hidden bg-board text-paper"
        >
            {callView.on && <PointerRing />}
            {live && interview && (
                <StageBar live={live} track={interview.track} roundMinutes={interview.roundMinutes} canControl={canUsePanel} onStage={setStage} onPause={setPaused}
                    confirmStart={interview.mode === "company"} locked={locked} callView={callView}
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
            {details && interview && !live?.endedAt && <RequirementStrip key={String(waiting)} followUps={interview.followUps} large={callView.on} />}

            <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
                <RoomRail
                    view={viewMode}
                    onView={setViewMode}
                    textLabel={isLld ? "Text" : "Notes"}
                    onHelp={() => setHelpOpen(true)}
                    themed={!callView.on}
                    // In call view only the AI call goes away from sight, so a running one is not cut off
                    ai={<div className={callView.on && !aiEnabled ? "hidden" : "contents"}>
                        <VoiceInterviewer
                            roomId={roomId}
                            aiAvailable={interview?.mode === "company" ? aiEnabled : undefined}
                            bringsKey={interview?.mode !== "company" || canControl(interview.role)}
                            {...(isLld && { diagramText, codeText })}
                        />
                    </div>}
                    // The meeting carries the voice
                    talk={<div className={callView.on ? "hidden" : "contents"}>
                        <button type="button" title="Toggle Room Chat" aria-pressed={panel === "chat"} onClick={toggle("chat").onToggle} className="rm-rail-item">
                            <MessageSquare />Chat{unread > 0 && <span className="rm-badge" aria-label={`${unread} new`}>{unread}</span>}
                        </button>
                        <VoiceChat roomId={roomId} socket={socket} userId={myUserInfo.userId} userName={myUserInfo.name} />
                        {!(live && interview) && <Timer />}
                    </div>}
                />

                {/* The text and the board. One above the other on a phone. */}
                <div ref={workspaceRef} className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
                    {/* In an LLD interview the text is hidden, not removed, so the code keeps syncing. */}
                    {(viewMode !== "canvas" || (isLld && !waiting)) && (
                        <div
                            style={{ "--text-width": `${splitRatio}%` } as React.CSSProperties}
                            className={`min-h-0 min-w-0 shrink-0 overflow-hidden ${
                                viewMode === "canvas" ? "hidden" : viewMode === "document" ? "h-full w-full" : "h-1/2 w-full border-b border-line md:h-full md:w-[var(--text-width)] md:border-b-0"}`}
                        >
                            {waiting ? <WaitingPanel /> : isLld ? (
                                <div className="flex h-full flex-col">
                                    <div role="tablist" aria-label="Interview" className="rm-bar">
                                        {LLD_TABS.map((name, i) => (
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
                                                    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? LLD_TABS.length - 1 : 0;
                                                    if (!step) return;
                                                    const target = LLD_TABS[(i + step) % LLD_TABS.length]!;
                                                    setTab(target);
                                                    document.getElementById(`tab-${target}`)?.focus();
                                                }}
                                                className="rm-tab !h-9"
                                            >
                                                {name}
                                                {name === "Brief" && followUpsShown > followUpsSeen && (
                                                    <span className="bg-marigold px-1.5 py-0.5 text-xs text-board">New</span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                    {/* The board listens on window for Ctrl+Z, Delete and Space */}
                                    <div className="min-h-0 flex-1" onKeyDown={(e) => e.stopPropagation()}>
                                        <div role="tabpanel" id="panel-Brief" aria-labelledby="tab-Brief" hidden={tab !== "Brief"} className="h-full">
                                            <BriefPanel problem={problem} followUps={interview.followUps} />
                                        </div>
                                        <div role="tabpanel" id="panel-Notes" aria-labelledby="tab-Notes" hidden={tab !== "Notes"} className="h-full">
                                            <DocumentEditor roomId={roomId} readOnly={locked} template={NOTE_HEADINGS} />
                                        </div>
                                        <div role="tabpanel" id="panel-Code" aria-labelledby="tab-Code" hidden={tab !== "Code"} className="h-full">
                                            {/* A new copy on locking or unlocking shows exactly what the server has */}
                                            <CodeEditor key={String(locked)} readOnly={locked} textSize={callView.on ? callView.size : undefined} roomId={roomId} socket={socket} userName={myUserInfo.name} onCodeChange={setCodeText}
                                                outline={(language) => diagramToCode(drawerRef.current?.shapes() ?? [], language)} />
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <DocumentEditor roomId={roomId} problemId={interview?.problemId ?? undefined} readOnly={locked} />
                            )}
                        </div>
                    )}

                    {viewMode === "both" && (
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
                            className="hidden w-[7px] shrink-0 cursor-col-resize touch-none select-none border-x border-line bg-board hover:bg-accent focus-visible:bg-accent focus-visible:outline-none active:bg-accent md:block"
                        />
                    )}

                    {/* Hidden, not removed, so the zoom and undo history survive. */}
                    <div className={`min-h-0 min-w-0 flex-1 flex-col ${viewMode === "document" ? "hidden" : "flex"}`}>
                        <BoardBar
                            zoom={zoom}
                            locked={locked}
                            compact={dimensions.width < 480}
                            sheet={sheet}
                            onSheet={setSheet}
                            onUndo={() => drawerRef.current?.undo()}
                            onRedo={() => drawerRef.current?.redo()}
                            onResetView={() => drawerRef.current?.resetView()}
                            onFit={() => drawerRef.current?.fitToBoard()}
                            onImage={handleImageUpload}
                            onExport={handleExport}
                            assistant={callView.on || noAi ? undefined : toggle("assistant")}
                            slides={callView.on ? undefined : toggle("slides")}
                        />
                        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                            {!locked && <Toolbar selectedTool={selectedTool} onSelect={setSelectedTool} selectedColor={selectedColor} onColorSelect={setSelectedColor} sheet={sheetColor} />}
                            <div ref={boardRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
                                <canvas
                                    ref={canvasRef}
                                    width={Math.round(dimensions.width * dimensions.ratio)}
                                    height={Math.round(dimensions.height * dimensions.ratio)}
                                    style={{ width: dimensions.width, height: dimensions.height }}
                                    className="absolute left-0 top-0"
                                ></canvas>
                                {!umlTarget && !locked && (selectedTool === "class" || selectedTool === "connector") && (
                                    <UmlOptions tool={selectedTool} classKind={classKind} onClassKind={setClassKind} relation={relation} onRelation={setRelation} />
                                )}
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

                <AssistantPanel isOpen={panel === "assistant" && !callView.on && !noAi} onClose={closePanel} />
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
            </div>
            {helpOpen && <ShortcutHelp interview={inInterview} onClose={() => setHelpOpen(false)} />}
        </div>
    );
}
