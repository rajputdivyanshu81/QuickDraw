"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AArrowDown, AArrowUp, ClipboardList, MonitorUp, Pause, Play } from "lucide-react";
import type { RoundMinutes } from "@repo/common/interview";
import type { InterviewStage } from "@repo/common/types";
import type { CallView } from "@/hooks/useCallView";
import type { LiveStage } from "@/hooks/useInterviewStage";
import { extendedMinutes, formatSeconds, stagesFor, timeLeft } from "@/lib/interview-stages";

interface StageBarProps {
    live: LiveStage;
    /** null when no question was chosen */
    track: "HLD" | "LLD" | null;
    roundMinutes: RoundMinutes;
    /** Only the owner and interviewers. The server checks too. */
    canControl: boolean;
    /** It can only start after that was undone. */
    cancelled?: boolean;
    onStage: (stage: InterviewStage, minutes?: number) => void;
    onPause: (paused: boolean) => void;
    /** Starting shows the problem to the candidate, so ask first. */
    confirmStart?: boolean;
    /** This person can no longer change anything. */
    locked?: boolean;
    /** Shown in the Extend stage. */
    reveal?: ReactNode;
    /** Left out in the interviewer's own window, where the buttons go on more than one line instead. */
    callView?: CallView;
    /** The button for the panel beside the board. Left out for candidates. */
    tools?: { label: string; open: boolean; onToggle: () => void };
}

/** Where the interview is and how long is left. Everyone sees the same. */
export function StageBar({ live, track, roundMinutes, canControl: inCharge, cancelled = false, onStage: setStage, onPause, confirmStart = false, locked = false, callView, tools, reveal }: StageBarProps) {
    const canControl = inCharge && !cancelled;
    const onStage: StageBarProps["onStage"] = (stage, minutes) => {
        const question = track
            ? "Start the interview? The candidate will see the problem, and it cannot be hidden again."
            : "You have not chosen a question. After the start you can only show built-in problems: pick one in HLD, LLD or DSA above the board, and the candidate sees it. Start anyway?";
        if (confirmStart && !live.startedAt && !window.confirm(question)) return;
        setStage(stage, minutes || undefined);
    };
    const [now, setNow] = useState(() => Date.now());
    const { stageEndsAt } = live;
    useEffect(() => {
        setNow(Date.now());
        if (!stageEndsAt) return;
        const timer = setInterval(() => setNow(Date.now()), 500);
        return () => clearInterval(timer);
    }, [stageEndsAt]);

    const stages = stagesFor(track, roundMinutes);
    const current = stages.find((s) => s.id === live.stage) ?? stages[0]!;
    const steps = stages.filter((s) => s.id !== "DONE");
    const at = steps.indexOf(current);
    const next = steps[at + 1];
    const done = live.stage === "DONE";
    const left = timeLeft(live, now);
    const paused = live.pausedSeconds !== null;

    return (
        <section aria-label="Interview progress" className={`flex shrink-0 items-center gap-2 border-b border-line bg-board px-2 ${callView ? "no-scrollbar h-[49px] overflow-x-auto" : "flex-wrap py-2"}`}>
            <ol className="flex shrink-0 items-center">
                {steps.map((step, i) => {
                    const look = {
                        "aria-current": step.id === live.stage ? "step" as const : undefined,
                        className: `rm-tab !h-9 ${callView?.on ? "!text-base" : ""} ${done || i < at ? "text-paper" : ""}`,
                    };
                    return (
                        <li key={step.id}>
                            {canControl ? (
                                <button type="button" title={step.minutes ? `Start ${step.label} (${step.minutes} min)` : `Start ${step.label}`} onClick={() => onStage(step.id, step.minutes)} {...look}>
                                    {step.label}
                                </button>
                            ) : <span {...look}>{step.label}</span>}
                        </li>
                    );
                })}
            </ol>

            <p className={`hidden min-w-0 truncate px-1 text-muted xl:block ${callView?.on ? "text-base" : "text-sm"}`} title={current.goal}>{current.goal}</p>
            {live.stage === "EXTEND" && reveal}

            <div className={`ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap text-sm ${callView ? "" : "flex-wrap"}`}>
                {left !== null && (
                    <span role="timer" aria-label="Time left in this stage" className={`px-1 font-num tabular-nums ${paused ? "opacity-60" : ""} ${callView?.on ? "text-2xl font-semibold" : "text-[15px]"} ${left === 0 ? "text-warn" : left <= 60 ? "text-marigold" : ""}`}>
                        {formatSeconds(left)}
                    </span>
                )}
                {/* Said once by screen readers, unlike the ticking timer */}
                <span role="status" className={paused ? "text-marigold" : "text-warn"}>{paused ? "Paused" : left === 0 ? "Time is up" : ""}</span>
                {done && <span className="px-1">Finished</span>}
                {locked && <span className="px-1 text-marigold">Your work is saved and can no longer be changed</span>}
                {cancelled
                    ? <span className="px-1 text-warn">Cancelled{inCharge && ". To start it, undo that on the page of the interview."}</span>
                    : !live.startedAt && !canControl && <span className="px-1 text-muted">Not started yet</span>}
                {canControl && !done && (
                    <>
                        {!live.startedAt && (
                            <button type="button" onClick={() => onStage(current.id, current.minutes)} className="rm-btn rm-btn-main">
                                {confirmStart ? "Start interview" : roundMinutes ? "Start timer" : "Start"}
                            </button>
                        )}
                        {left !== null && (
                            <button type="button" onClick={() => onPause(!paused)} className="rm-btn">
                                {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                                {paused ? "Resume" : "Pause"}
                            </button>
                        )}
                        {left !== null && !paused && (
                            <button type="button" onClick={() => onStage(current.id, extendedMinutes(left, 5))} className="rm-btn">+5 min</button>
                        )}
                        {live.startedAt && next && (
                            <button type="button" onClick={() => onStage(next.id, next.minutes)} className="rm-btn">Next: {next.label}</button>
                        )}
                        {live.startedAt && !next && (
                            <button
                                type="button"
                                onClick={() => { if (window.confirm(confirmStart ? "Finish the interview? The candidate can no longer change their work. To reopen it, choose any stage." : "Finish your practice? You can still change your work.")) onStage("DONE"); }}
                                className="rm-btn"
                            >
                                Finish
                            </button>
                        )}
                    </>
                )}
                {callView?.on && (
                    <span className="flex">
                        <button type="button" aria-label="Smaller text" title="Smaller text" disabled={!callView.smaller} onClick={callView.smaller} className="rm-icon">
                            <AArrowDown aria-hidden="true" />
                        </button>
                        <button type="button" aria-label="Larger text" title="Larger text" disabled={!callView.larger} onClick={callView.larger} className="rm-icon">
                            <AArrowUp aria-hidden="true" />
                        </button>
                    </span>
                )}
                {callView && (
                    <button type="button" aria-pressed={callView.on} title="Large, light text and fewer buttons, for sharing your screen" onClick={() => callView.toggle(!callView.on)} className="rm-btn">
                        <MonitorUp aria-hidden="true" /> Call view
                    </button>
                )}
                {tools && (
                    <button id="iv-panel-toggle" type="button" aria-expanded={tools.open} aria-controls="iv-panel" onClick={tools.onToggle} className="rm-btn">
                        <ClipboardList aria-hidden="true" /> {tools.label}
                    </button>
                )}
            </div>
        </section>
    );
}
