"use client";
import {useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo} from "react";
import { initDraw, type SequenceTarget, type UmlTarget } from "@/draw";
import type { ClassKind, Relation } from "@/draw/uml";
import { Toolbar, Tool } from "./Toolbar";
import { Sidebar } from "./Sidebar";
import jsPDF from "jspdf";
import { useSearchParams, useRouter } from "next/navigation";

import { Undo, Redo, MessageSquare, FileText, SplitSquareHorizontal, File, PenTool, Sparkles, Home, Share2, Check } from "lucide-react";
import { ChatSidebar } from "./ChatSidebar";
import { PPTBuilder } from "./PPTBuilder";
import { VoiceChat } from "./VoiceChat";
import { DocumentEditor } from "./DocumentEditor";
import { Timer } from "./Timer";
import { VoiceInterviewer } from "./VoiceInterviewer";
import { MARGIN as SEQUENCE_EDITOR_GAP, MAX_HEIGHT as SEQUENCE_EDITOR_HEIGHT, SequenceEditor } from "./SequenceEditor";
import { UmlEditor } from "./UmlEditor";
import { UmlOptions } from "./UmlOptions";
import dynamic from "next/dynamic";
import { useAuth } from "@clerk/nextjs";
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
import "./interview/call-view.css";
import { LLD_PROBLEMS } from "@/config/lld-problems";

const CodeEditor = dynamic(() => import("./CodeEditor").then((m) => m.CodeEditor), {
    ssr: false,
    loading: () => <p className="p-4 text-sm text-gray-400">Loading code...</p>,
});

const STAGE_BAR_HEIGHT = 44;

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
    const [chatOpen, setChatOpen] = useState(false);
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

    useEffect(() => {
        console.log("Canvas MyUserInfo:", myUserInfo);
    }, [myUserInfo]);

    const searchParams = useSearchParams();
    const router = useRouter();
    const problemId = searchParams.get("problemId");

    const [copied, setCopied] = useState(false);
    const handleCopyLink = () => {
        navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const [viewMode, setViewMode] = useState<"canvas" | "document" | "both">(problemId || status.details?.interview.track ? "both" : "canvas");
    const [dimensions, setDimensions] = useState({ width: 0, height: 0, ratio: 1 });
    const [splitRatio, setSplitRatio] = useState(50);
    const [isResizingSplit, setIsResizingSplit] = useState(false);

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
    const [panelOpen, setPanelOpen] = useState(false);
    const canUsePanel = !!interview && canControl(interview.role);
    // The self-check and the model answer are in the panel
    const practiceDone = canUsePanel && interview.mode === "solo" && !!live?.endedAt;
    useEffect(() => { if (practiceDone) setPanelOpen(true); }, [practiceDone]);
    const stageBarHeight = live && interview ? STAGE_BAR_HEIGHT : 0;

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

    const [backgroundColor, setBackgroundColor] = useState<string>("#ffffff");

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


    const handleResizerMouseDown = (e: React.MouseEvent) => {
        setIsResizingSplit(true);
        e.preventDefault();
    };

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isResizingSplit) return;
            const newRatio = (e.clientX / (workspaceRef.current?.clientWidth || window.innerWidth)) * 100;
            // Constrain between 20% and 80% to prevent squishing layout
            setSplitRatio(Math.max(20, Math.min(80, newRatio)));
        };

        const handleMouseUp = () => {
            setIsResizingSplit(false);
        };

        if (isResizingSplit) {
            window.addEventListener("mousemove", handleMouseMove);
            window.addEventListener("mouseup", handleMouseUp);
        }

        return () => {
            window.removeEventListener("mousemove", handleMouseMove);
            window.removeEventListener("mouseup", handleMouseUp);
        };
    }, [isResizingSplit]);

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

    useEffect(() => {
        if (drawerRef.current) {
            drawerRef.current.updateBackgroundColor(backgroundColor);
        }
    }, [backgroundColor]);

    const lockedRef = useRef(locked);
    lockedRef.current = locked;
    useEffect(() => {
        drawerRef.current?.setReadOnly(locked);
        if (locked) {
            setUmlTarget(null);
            setSequenceTarget(null);
        }
    }, [locked]);

    const [pptOpen, setPptOpen] = useState(false);
    const [slides, setSlides] = useState<{
        id: string;
        image: string;
        elements: any[];
        pencilImage: string | null;
        width: number;
        height: number;
        bgColor: string;
    }[]>([]);

    const handleCapture = (captureData: {
        image: string; elements: any[]; pencilImage: string | null;
        width: number; height: number; bgColor: string;
    }) => {
        setSlides(prev => [...prev, { id: Math.random().toString(36), ...captureData }]);
        // Optional: switch back to select tool or keep capturing?
        // drawerRef.current?.updateTool("select");
        // For smoother UX, let's keep capturing but maybe show a toast?
    };

    const handleDeleteSlide = (id: string) => {
        setSlides(prev => prev.filter(s => s.id !== id));
    };

    const handleDownload = (format: "png" | "pdf") => {
        console.log("Canvas handleDownload triggered with format:", format);
        if (!canvasRef.current) {
            console.error("Canvas ref is missing");
            return;
        }
        
        try {
            if (format === "png") {
                console.log("Generating PNG...");
                const link = document.createElement("a");
                link.download = `drawflow-export-${Date.now()}.png`;
                link.href = canvasRef.current.toDataURL("image/png");
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                console.log("PNG download triggered successfully");
            } else {
                console.log("Generating PDF...");
                const pdf = new jsPDF("l", "px", [dimensions.width, dimensions.height]);
                const imgData = canvasRef.current.toDataURL("image/png");
                pdf.addImage(imgData, "PNG", 0, 0, dimensions.width, dimensions.height);
                pdf.save(`drawflow-export-${Date.now()}.pdf`);
                console.log("PDF download triggered successfully");
            }
        } catch (error) {
            console.error("Download failed inside handleDownload:", error);
        }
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
                    backgroundColor,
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
                    drawer.updateBackgroundColor(backgroundColor);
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
                
                // Calculate world coordinates for the center of the screen
                const centerX = (window.innerWidth / 2 - camX) / scale;
                const centerY = (window.innerHeight / 2 - camY) / scale;
                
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

    /** The board without the toolbar and the voice buttons, for placing the editor. */
    const boardArea = () => {
        const board = canvasRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        return { left: board.left + 8, top: board.top + 8, right: board.right - (viewMode === "both" ? 128 : 8), bottom: board.bottom - 88 };
    };

    const keepSequenceVisible = (id: string) => {
        const area = boardArea();
        drawerRef.current?.showAbove(id, area.bottom - SEQUENCE_EDITOR_GAP - Math.min(SEQUENCE_EDITOR_HEIGHT, (area.bottom - area.top) * 0.4));
    };
    useEffect(() => {
        if (sequenceTarget) keepSequenceVisible(sequenceTarget.shape.id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sequenceTarget]);

    return (
        <div
            style={{ "--stage-bar": `${stageBarHeight}px`, "--call-zoom": callView.size / 16 } as React.CSSProperties}
            className={`flex flex-col w-screen h-screen overflow-hidden bg-[#121212] ${callView.on ? "call-view" : ""}`}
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
                    tools={canUsePanel ? { label: panelTitle(interview.mode), open: panelOpen, onToggle: () => setPanelOpen(!panelOpen) } : undefined}
                />
            )}
            {details && interview && !live?.endedAt && <RequirementStrip key={String(waiting)} followUps={interview.followUps} large={callView.on} />}
            <div className="flex w-full flex-1 min-h-0">
            {/* contain keeps the floating buttons inside this area, clear of the stage bar and the panel */}
            <div ref={workspaceRef} className={`relative flex flex-1 min-w-0 ${stageBarHeight ? "[contain:layout]" : ""}`}>
            {/* View Mode Toggle (Top Left - Vertical Layout to prevent Toolbar overlap) */}
            <div className="absolute top-4 left-4 z-[60] flex flex-col bg-[#1e1e1e] border border-[#2a2a2a] rounded-xl p-1 shadow-xl gap-1 bg-[#1e1e1e]/90 backdrop-blur">
                <button 
                    onClick={() => router.push("/")}
                    className="p-2 rounded-lg flex items-center justify-center transition-colors text-gray-400 hover:text-indigo-400 hover:bg-[#2a2a2a]/50"
                    title="Back to Dashboard"
                >
                    <Home className="w-5 h-5" />
                </button>
                <button 
                    onClick={handleCopyLink}
                    className="p-2 rounded-lg flex items-center justify-center transition-colors text-gray-400 hover:text-emerald-400 hover:bg-[#2a2a2a]/50"
                    title={copied ? "Link Copied!" : "Copy Share Link"}
                >
                    {copied ? <Check className="w-5 h-5 text-emerald-400 animate-pulse" /> : <Share2 className="w-5 h-5" />}
                </button>
                <div className="h-px bg-[#2a2a2a] mx-1" />
                <button 
                    onClick={() => setViewMode("document")}
                    className={`p-2 rounded-lg flex items-center justify-center transition-colors ${viewMode === "document" ? "bg-[#2a2a2a] text-indigo-400 border border-[#3a3a3a]" : "text-gray-400 hover:text-gray-200"}`}
                    title="Document Only"
                >
                    <File className="w-5 h-5" />
                </button>
                <button 
                    onClick={() => setViewMode("both")}
                    className={`p-2 rounded-lg flex items-center justify-center transition-colors ${viewMode === "both" ? "bg-[#2a2a2a] text-indigo-400 border border-[#3a3a3a]" : "text-gray-400 hover:text-gray-200"}`}
                    title="Split View"
                >
                    <SplitSquareHorizontal className="w-5 h-5" />
                </button>
                <button 
                    onClick={() => setViewMode("canvas")}
                    className={`p-2 rounded-lg flex items-center justify-center transition-colors ${viewMode === "canvas" ? "bg-[#2a2a2a] text-indigo-400 border border-[#3a3a3a]" : "text-gray-400 hover:text-gray-200"}`}
                    title="Canvas Only"
                >
                    <PenTool className="w-5 h-5" />
                </button>
                {/* In call view only the voice call goes away from sight, so a running one is not cut off */}
                <div className={callView.on && !aiEnabled ? "hidden" : "contents"}>
                    <div className="h-px bg-[#2a2a2a] mx-1" />
                    <VoiceInterviewer
                        roomId={roomId}
                        inline={true}
                        aiAvailable={interview?.mode === "company" ? aiEnabled : undefined}
                        bringsKey={interview?.mode !== "company" || canControl(interview.role)}
                        {...(isLld && { diagramText, codeText })}
                    />
                </div>
            </div>

            {/* Document Panel. In an LLD interview it is hidden, not removed, so the code keeps syncing. */}
            {(viewMode !== "canvas" || (isLld && !waiting)) && (
                <div 
                    style={{ width: viewMode === "both" ? `${splitRatio}%` : "100%" }}
                    className={`h-full shrink-0 overflow-hidden ${viewMode === "canvas" ? "hidden" : ""} ${isResizingSplit ? "pointer-events-none select-none" : ""}`}
                >
                    {waiting ? <WaitingPanel /> : isLld ? (
                        <div className="flex h-full flex-col bg-[#121212]">
                            <div role="tablist" aria-label="Interview" className="flex h-14 shrink-0 items-center gap-1 border-b border-[#2a2a2a] pl-20 pr-3">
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
                                        className={`rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${tab === name ? "bg-[#2a2a2a] text-white" : "text-gray-400 hover:text-white"}`}
                                    >
                                        {name}
                                        {name === "Brief" && followUpsShown > followUpsSeen && (
                                            <span className="ml-1.5 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">New</span>
                                        )}
                                    </button>
                                ))}
                            </div>
                            {/* The board listens on window for Ctrl+Z, Delete and Space */}
                            <div className="min-h-0 flex-1" onKeyDown={(e) => e.stopPropagation()}>
                                <div role="tabpanel" id="panel-Brief" aria-labelledby="tab-Brief" hidden={tab !== "Brief"} className="h-full pl-14">
                                    <BriefPanel problem={interview.question ?? LLD_PROBLEMS.find((p) => p.id === interview.problemId)} followUps={interview.followUps} />
                                </div>
                                <div role="tabpanel" id="panel-Notes" aria-labelledby="tab-Notes" hidden={tab !== "Notes"} className="h-full">
                                    <DocumentEditor roomId={roomId} readOnly={locked} template={NOTE_HEADINGS} />
                                </div>
                                <div role="tabpanel" id="panel-Code" aria-labelledby="tab-Code" hidden={tab !== "Code"} className="h-full pl-[72px]">
                                    {/* A new copy on locking or unlocking shows exactly what the server has */}
                                    <CodeEditor key={String(locked)} readOnly={locked} lightTextSize={callView.on ? callView.size : undefined} roomId={roomId} socket={socket} userName={myUserInfo.name} onCodeChange={setCodeText}
                                        outline={(language) => diagramToCode(drawerRef.current?.shapes() ?? [], language)} />
                                </div>
                            </div>
                        </div>
                    ) : (
                        <DocumentEditor roomId={roomId} problemId={interview?.problemId ?? undefined} readOnly={locked} />
                    )}
                </div>
            )}

            {/* Resizer Handle */}
            {viewMode === "both" && (
                <div 
                    onMouseDown={handleResizerMouseDown}
                    className="w-1.5 hover:w-2 h-full cursor-col-resize bg-[#1e1e1e] hover:bg-indigo-600 border-x border-[#121212] z-50 flex items-center justify-center transition-all shrink-0 select-none group"
                >
                    <div className="w-[2px] h-8 bg-gray-700 group-hover:bg-white rounded transition-colors" />
                </div>
            )}

            {/* Canvas Panel. Hidden, not removed, so the zoom, undo history and voice call survive. */}
                <div 
                    style={{ width: viewMode === "both" ? `${100 - splitRatio}%` : "100%" }}
                    className={`relative h-full flex-col shrink-0 overflow-hidden ${viewMode === "document" ? "hidden" : "flex"} ${isResizingSplit ? "pointer-events-none select-none" : ""}`}
                >
                    
                    {/* Whiteboard Header Navbar (only in split screen) */}
                    {viewMode === "both" && (
                        <div className="w-full h-14 bg-[#1e1e1e] border-b border-[#2a2a2a] flex items-center justify-between px-4 z-[45] shrink-0">
                            {/* Left Side: Background Color Picker & Undo/Redo */}
                            <div className="flex items-center gap-3">
                                <Sidebar 
                                    selectedBgColor={backgroundColor} 
                                    onBgColorSelect={setBackgroundColor} 
                                    inline={true}
                                />
                                <div className="w-px h-5 bg-[#2a2a2a]" />
                                <div className="flex bg-[#2a2a2a]/60 border border-[#2a2a2a] rounded-lg p-0.5">
                                    <button 
                                        onClick={() => drawerRef.current?.undo()} 
                                        className="p-1.5 hover:bg-[#2a2a2a] text-gray-400 hover:text-white rounded transition-colors" 
                                        title="Undo (Ctrl+Z)"
                                    >
                                        <Undo className="w-4 h-4" />
                                    </button>
                                    <div className="w-px h-4 bg-[#2a2a2a] my-auto" />
                                    <button 
                                        onClick={() => drawerRef.current?.redo()} 
                                        className="p-1.5 hover:bg-[#2a2a2a] text-gray-400 hover:text-white rounded transition-colors" 
                                        title="Redo (Ctrl+Y)"
                                    >
                                        <Redo className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {/* Right Side: AI Assistant, PPT, Chat */}
                            {!callView.on && <div className="flex items-center gap-2">
                                {!noAi && <button 
                                    onClick={() => window.dispatchEvent(new CustomEvent("open-ai-chat"))}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-lg text-xs font-semibold shadow transition-all active:scale-95 shrink-0"
                                >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>AI Assistant</span>
                                </button>}
                                <button 
                                    onClick={() => setPptOpen(!pptOpen)} 
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all shrink-0 ${
                                        pptOpen 
                                            ? 'bg-indigo-600 border-indigo-700 text-white' 
                                            : 'bg-[#2a2a2a] border-[#3a3a3a] text-gray-300 hover:text-white'
                                    }`}
                                >
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>PPT</span>
                                </button>
                                <button 
                                    onClick={() => setChatOpen(true)} 
                                    className="flex items-center gap-1.5 bg-[#2a2a2a] hover:bg-[#323232] text-gray-300 hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#3a3a3a] transition-all shrink-0"
                                >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                    <span>Chat</span>
                                </button>
                            </div>}
                        </div>
                    )}

                    {/* Floating Controls for Canvas Only mode */}
                    {viewMode === "canvas" && (
                        <>
                            {/* Floating Sidebar (Palette) */}
                            <Sidebar 
                                selectedBgColor={backgroundColor} 
                                onBgColorSelect={setBackgroundColor} 
                                inline={false}
                            />

                            {/* Floating Undo/Redo */}
                            <div className="absolute bottom-24 md:bottom-8 left-4 z-50 flex flex-col gap-2 bg-white/90 backdrop-blur-sm p-1.5 rounded-2xl shadow-xl border border-gray-200">
                                <button 
                                    onClick={() => drawerRef.current?.undo()}
                                    className="p-2.5 hover:bg-gray-100 rounded-xl transition-colors text-gray-700"
                                    title="Undo (Ctrl+Z)"
                                >
                                    <Undo className="w-5 h-5" />
                                </button>
                                <div className="h-px bg-gray-100 mx-1" />
                                <button 
                                    onClick={() => drawerRef.current?.redo()}
                                    className="p-2.5 hover:bg-gray-100 rounded-xl transition-colors text-gray-700"
                                    title="Redo (Ctrl+Y)"
                                >
                                    <Redo className="w-5 h-5" />
                                </button>
                            </div>
                        </>
                    )}

                    {!locked && <Toolbar 
                        selectedTool={selectedTool} 
                        onSelect={(t) => setSelectedTool(t)} 
                        selectedColor={selectedColor}
                        onColorSelect={(c) => setSelectedColor(c)}
                        onDownload={handleDownload}
                        onImageUpload={handleImageUpload}
                        onResetView={() => drawerRef.current?.resetView()}
                        onFit={() => drawerRef.current?.fitToBoard()}
                        onHelp={() => setHelpOpen(true)}
                        zoom={zoom}
                        vertical={viewMode === "both"}
                        pptOpen={pptOpen}
                        onPptToggle={callView.on ? undefined : () => setPptOpen(!pptOpen)}
                        chatOpen={chatOpen}
                        onChatToggle={callView.on ? undefined : () => setChatOpen(!chatOpen)}
                    />}

                    {!umlTarget && !locked && (selectedTool === "class" || selectedTool === "connector") && (
                        <UmlOptions
                            tool={selectedTool}
                            classKind={classKind}
                            onClassKind={setClassKind}
                            relation={relation}
                            onRelation={setRelation}
                            vertical={viewMode === "both"}
                        />
                    )}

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

                    <PPTBuilder 
                        isOpen={pptOpen && !callView.on} 
                        onClose={() => setPptOpen(false)}
                        onCaptureRequest={() => setSelectedTool("ppt-capture")}
                        slides={slides}
                        onDeleteSlide={handleDeleteSlide}
                    />

                    <ChatSidebar 
                        isOpen={chatOpen && !callView.on} 
                        onClose={() => setChatOpen(false)} 
                        roomId={roomId} 
                        socket={socket}
                        userId={myUserInfo.userId}
                    />

                    {/* The meeting carries the voice */}
                    <div className={callView.on ? "hidden" : "contents"}>
                        <VoiceChat 
                            roomId={roomId} 
                            socket={socket} 
                            userId={myUserInfo.userId}
                            userName={myUserInfo.name}
                        />
                    </div>

                    <div ref={boardRef} className="relative min-h-0 flex-1 overflow-hidden">
                    <canvas 
                        ref={canvasRef} 
                        width={Math.round(dimensions.width * dimensions.ratio)}
                        height={Math.round(dimensions.height * dimensions.ratio)}
                        style={{ width: dimensions.width, height: dimensions.height }}
                        className={`absolute left-0 top-0 ${selectedTool === "ppt-capture" ? "cursor-crosshair" : ""}`}
                    ></canvas>
                    </div>
                </div>
            
            {helpOpen && <ShortcutHelp interview={inInterview} onClose={() => setHelpOpen(false)} />}
            {/* Global Draggable Floating Timer */}
            {!stageBarHeight && <Timer />}
            </div>
            <InterviewerPanel roomId={roomId} status={panelStatus} live={live} open={panelOpen} onClose={() => setPanelOpen(false)} {...(isLld && { diagramText, codeText })} />
            </div>
        </div>
    );
}