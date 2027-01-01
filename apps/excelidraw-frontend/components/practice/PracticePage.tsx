"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Lightbulb, PenLine } from "lucide-react";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { useDsaProgress } from "@/hooks/useDsaProgress";
import { useHints } from "@/hooks/useHints";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { useRoomSocket } from "@/hooks/useRoomSocket";
import { STATUS_TEXT, practicePath } from "@/lib/dsa-progress";
import { InterviewApiError } from "@/lib/interviews-api";
import { WAKING_TEXT } from "@/lib/wake-backends";
import type { PutAnswer } from "../CodeEditor";
import { DsaSubmissions } from "../DsaSubmissions";
import { NoticeArea } from "../Notice";
import { PracticeTimer } from "../PracticeTimer";
import { DsaSheet } from "../ProblemSheet";
import { ThemeToggle } from "../ThemeToggle";
import { useWaking } from "../WakingNote";
import { Hints } from "./Hints";
import { Splitter } from "./Splitter";

const Loading = ({ children }: { children: ReactNode }) => <p role="status" className="p-4 text-muted">{children}</p>;
const CodeEditor = dynamic(() => import("../CodeEditor").then((m) => m.CodeEditor), { ssr: false, loading: () => <Loading>Loading your code...</Loading> });
// Most problems are solved without it, so it comes when somebody asks for it
const Scratchpad = dynamic(() => import("./Scratchpad"), { ssr: false, loading: () => <Loading>Opening the scratchpad...</Loading> });

/** Below this the problem and the code are not side by side. */
const WIDE = "(min-width: 900px)";
const watchWidth = (changed: () => void) => {
    const media = window.matchMedia(WIDE);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
};
const useIsWide = () => useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE).matches, () => true);

const SHEETS = ["Problem", "Hints", "Submissions"] as const;
const PARTS = ["Problem", "Code", "Hints", "Submissions", "Scratchpad"] as const;
type Part = (typeof PARTS)[number];

type Connection = Omit<ReturnType<typeof useRoomSocket>, "access" | "trouble">;
/** The code is kept in a room of its own, which the page never mentions. */
function Connect({ roomId, onChange }: { roomId: string; onChange: (connection: Connection) => void }) {
    const { error, finished, socket, status, token, everLive, server } = useRoomSocket(roomId);
    useEffect(() => {
        onChange({ error, finished, socket, status, token, everLive, server });
    }, [onChange, error, finished, socket, status, token, everLive, server]);
    return null;
}

/** One DSA problem to solve alone: the problem, the code with its tests, and a scratchpad for who wants one. */
export function PracticePage({ problemId }: { problemId: string }) {
    const api = useInterviewsApi();
    const place = DSA_PROBLEMS.findIndex((p) => p.id === problemId);
    const { data, error, reload } = useLoad(useCallback(() => api.openPractice(problemId), [api, problemId]));
    const roomId = data && String(data.roomId);
    const [connection, setConnection] = useState<Connection | null>(null);
    const { markOf, save, saves } = useDsaProgress(api, roomId ?? "", true);
    const mark = markOf(problemId);
    const waking = useWaking();

    const hints = useHints(problemId);
    const exists = (name: Part) => name !== "Hints" || hints.isOn;

    const isWide = useIsWide();
    /** The one in view on a small screen. */
    const [chosenPart, setPart] = useState<Part>("Problem");
    const part = exists(chosenPart) ? chosenPart : "Problem";
    /** The one beside the code. */
    const [chosenSheet, setSheet] = useState<(typeof SHEETS)[number]>("Problem");
    const sheet = exists(chosenSheet) ? chosenSheet : "Problem";
    const [putAnswer, setPutAnswer] = useState<PutAnswer | null>(null);
    const onCanPut = useCallback((put: PutAnswer | null) => setPutAnswer(() => put), []);
    const [sketching, setSketching] = useState(false);
    const [split, setSplit] = useState(42);
    const [sketchSplit, setSketchSplit] = useState(45);
    const show = (name: Part) => {
        setPart(name);
        if (name === "Scratchpad") setSketching(true);
        else if (name !== "Code") setSheet(name);
    };
    const toggleHints = () => {
        hints.turn?.(!hints.isOn);
        // It says there how they work, or that an AI key is missing
        if (!hints.isOn) show("Hints");
    };
    const isHidden = (name: Part) => !isWide && part !== name;
    const tabs = (names: readonly Part[], current: Part) => names.filter(exists).map((name) =>
        <button key={name} type="button" aria-pressed={current === name} onClick={() => show(name)} className="rm-tab !h-9 max-sm:!px-2.5">{name}</button>);

    const onUse = putAnswer && (async (answer: Parameters<PutAnswer>[0]) => {
        const problem = await putAnswer(answer);
        if (problem === null) setPart("Code");
        return problem;
    });

    // Like a WebSocket for everything that uses it
    const socket = connection?.everLive && !connection.error ? connection.socket as unknown as WebSocket : null;
    const token = connection?.token;
    let waiting: ReactNode = null;
    if (error !== null || connection?.error) {
        waiting = (
            <div role="alert" className="space-y-3 p-4">
                <p>{error instanceof InterviewApiError ? error.message : "Your code could not be loaded."} You can still read the problem.</p>
                <button type="button" onClick={() => (connection?.error ? window.location.reload() : void reload())} className="rm-btn">Try again</button>
            </div>
        );
    } else if (!socket || !token) {
        waiting = <Loading>{waking || connection?.server === "waking"
            ? WAKING_TEXT
            : connection?.server === "unreachable" || connection?.status === "reconnecting" ? "Can't reach the server. Still trying..." : "Loading your code..."}</Loading>;
    }

    const step = (by: 1 | -1, label: string, icon: ReactNode) => {
        const other = DSA_PROBLEMS[place + by];
        return other
            ? <Link href={practicePath(other.id)} aria-label={`${label}: ${other.title}`} title={`${label}: ${other.title}`} className="rm-icon">{icon}</Link>
            : <span className="rm-icon opacity-45">{icon}</span>;
    };

    return (
        <main className="flex h-dvh flex-col overflow-hidden bg-board text-paper">
            {roomId && <Connect roomId={roomId} onChange={setConnection} />}
            <nav aria-label="Practice" className="rm-bar gap-1">
                <Link href="/problems" aria-label="DSA problems" title="DSA problems" className="rm-tab !h-9 max-sm:!px-2.5"><ArrowLeft size={18} aria-hidden="true" /><span className="hidden sm:inline">DSA problems</span></Link>
                <span className="rm-sep hidden sm:block" />
                {step(-1, "Previous problem", <ChevronLeft />)}
                {step(1, "Next problem", <ChevronRight />)}
                <p role="status" className={`shrink-0 px-2 text-sm font-semibold ${mark === "solved" ? "" : "text-muted"}`}>{mark === "solved" && <span aria-hidden="true">✓ </span>}{mark !== "new" && <span className={mark === "solved" ? "max-sm:sr-only" : ""}>{STATUS_TEXT[mark]}</span>}</p>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    <PracticeTimer />
                    <button type="button" aria-pressed={hints.isOn} disabled={!hints.turn} onClick={toggleHints} title="Written hints from an AI when you are stuck" className="rm-btn max-sm:!px-2"><Lightbulb aria-hidden="true" /><span className="max-sm:sr-only">AI hints</span></button>
                    {isWide && <button type="button" aria-pressed={sketching} onClick={() => setSketching(!sketching)} className="rm-btn"><PenLine aria-hidden="true" />Scratchpad</button>}
                    <ThemeToggle className="rm-icon" />
                </div>
            </nav>
            {!isWide && (
                <div role="group" aria-label="Show" className="rm-bar">
                    {tabs(PARTS, part)}
                </div>
            )}

            <div className="relative flex min-h-0 flex-1">
                {/* Over the problem, not over Run and Submit */}
                <NoticeArea className="top-3 min-[900px]:items-start" />
                <div style={{ width: isWide ? `${split}%` : "100%" }} className={`min-h-0 shrink-0 flex-col ${isHidden(sheet) && isHidden("Scratchpad") ? "hidden" : "flex"}`}>
                    {/* The scratchpad listens on window for its keys */}
                    <div onKeyDown={(e) => e.stopPropagation()} style={isWide && sketching ? { height: `${sketchSplit}%` } : undefined}
                        className={isHidden(sheet) ? "hidden" : `flex flex-col ${isWide && sketching ? "shrink-0" : "min-h-0 flex-1"}`}>
                        {isWide && <div role="group" aria-label="Beside the code" className="rm-bar">{tabs(SHEETS, sheet)}</div>}
                        <div className={`min-h-0 flex-1 ${sheet === "Problem" ? "" : "hidden"}`}>
                            <DsaSheet problemId={problemId} heading="h1">
                                You only write what is asked for: the rest of the program is ours. Run tries your code with the examples or your own test cases, and Submit checks it with all tests. Your code is saved while you type.
                            </DsaSheet>
                        </div>
                        {hints.isOn && <Hints hints={hints} isInView={sheet === "Hints" && !isHidden("Hints")} onShow={() => show("Hints")} />}
                        {sheet === "Submissions" && <div className="min-h-0 flex-1 overflow-y-auto"><DsaSubmissions problemId={problemId} version={saves} onUse={onUse ?? undefined} /></div>}
                    </div>
                    {isWide && sketching && <Splitter direction="column" label="Height of the problem" percent={sketchSplit} onPercent={setSketchSplit} />}
                    {sketching && (
                        <div className={`min-h-0 flex-1 ${isHidden("Scratchpad") ? "hidden" : ""}`}>
                            {socket && token ? <Scratchpad roomId={roomId!} socket={socket} token={token} /> : waiting}
                        </div>
                    )}
                </div>
                {isWide && <Splitter direction="row" label="Width of the problem" percent={split} onPercent={setSplit} />}
                <div onKeyDown={(e) => e.stopPropagation()} className={`min-h-0 min-w-0 flex-1 ${isHidden("Code") ? "hidden" : ""}`}>
                    {waiting ?? <CodeEditor roomId={roomId!} socket={socket} userName="Me" onCanPut={onCanPut} onFileChange={hints.onFile} run={{ problemId, onSubmitted: save, isPractice: true, onResult: hints.onResult }} />}
                </div>
            </div>
        </main>
    );
}
