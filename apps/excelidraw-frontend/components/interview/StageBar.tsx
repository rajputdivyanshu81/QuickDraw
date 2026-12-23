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
    track: "HLD" | "LLD" | null;
    roundMinutes: RoundMinutes;
    /** Only the owner and interviewers. The server checks too. */
    canControl: boolean;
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

const buttonClass = "rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

/** Where the interview is and how long is left. Everyone sees the same. */
export function StageBar({ live, track, roundMinutes, canControl, onStage: setStage, onPause, confirmStart = false, locked = false, callView, tools, reveal }: StageBarProps) {
    const onStage: StageBarProps["onStage"] = (stage, minutes) => {
        if (confirmStart && !live.startedAt && !window.confirm("Start the interview? The candidate will see the problem, and it cannot be hidden again.")) return;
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
        <section aria-label="Interview progress" className={`flex items-center gap-3 px-3 shrink-0 bg-[#1a1a1a] border-b border-[#2a2a2a] text-gray-300 ${callView ? "h-11 overflow-x-auto no-scrollbar" : "flex-wrap py-2"}`}>
            <ol className="flex shrink-0 items-center gap-1">
                {steps.map((step, i) => {
                    const isCurrent = step.id === live.stage;
                    const look = isCurrent
                        ? "bg-indigo-600 text-white"
                        : done || i < at ? "text-gray-300" : "text-gray-400";
                    return (
                        <li key={step.id} aria-current={isCurrent ? "step" : undefined}>
                            {canControl ? (
                                <button
                                    type="button"
                                    title={step.minutes ? `Start ${step.label} (${step.minutes} min)` : `Start ${step.label}`}
                                    onClick={() => onStage(step.id, step.minutes)}
                                    className={`${buttonClass} ${look} ${isCurrent ? "" : "hover:bg-[#2a2a2a] hover:text-white"}`}
                                >
                                    {step.label}
                                </button>
                            ) : (
                                <span className={`${buttonClass} ${callView?.on ? "!text-sm" : ""} ${look}`}>{step.label}</span>
                            )}
                        </li>
                    );
                })}
            </ol>

            <p className={`hidden min-w-0 truncate xl:block ${callView?.on ? "text-base text-gray-100" : "text-xs text-gray-400"}`} title={current.goal}>{current.goal}</p>
            {live.stage === "EXTEND" && reveal}

            <div className={`ml-auto flex shrink-0 items-center gap-2 ${callView ? "" : "flex-wrap"}`}>
                {left !== null && (
                    <span role="timer" aria-label="Time left in this stage" className={`font-mono tabular-nums ${paused ? "opacity-60" : ""} ${callView?.on ? "text-2xl font-bold" : "text-sm"} ${left === 0 ? "text-red-400" : left <= 60 ? "text-amber-400" : "text-gray-100"}`}>
                        {formatSeconds(left)}
                    </span>
                )}
                {/* Said once by screen readers, unlike the ticking timer */}
                <span role="status" className={`text-xs whitespace-nowrap ${paused ? "text-amber-300" : "text-red-400"}`}>{paused ? "Paused" : left === 0 ? "Time is up" : ""}</span>
                {done && <span className="text-xs whitespace-nowrap">Finished</span>}
                {locked && <span className="text-xs whitespace-nowrap text-amber-300">Your work is saved and can no longer be changed</span>}
                {!live.startedAt && !canControl && <span className="text-xs whitespace-nowrap">Not started yet</span>}
                {canControl && !done && (
                    <>
                        {!live.startedAt && (
                            <button type="button" onClick={() => onStage(current.id, current.minutes)} className={`${buttonClass} bg-indigo-600 hover:bg-indigo-500 text-white`}>
                                {confirmStart ? "Start interview" : roundMinutes ? "Start timer" : "Start"}
                            </button>
                        )}
                        {left !== null && (
                            <button type="button" onClick={() => onPause(!paused)} className={`${buttonClass} flex items-center gap-1.5 bg-[#2a2a2a] hover:bg-[#3a3a3a]`}>
                                {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
                                {paused ? "Resume" : "Pause"}
                            </button>
                        )}
                        {left !== null && !paused && (
                            <button type="button" onClick={() => onStage(current.id, extendedMinutes(left, 5))} className={`${buttonClass} bg-[#2a2a2a] hover:bg-[#3a3a3a]`}>
                                +5 min
                            </button>
                        )}
                        {live.startedAt && next && (
                            <button type="button" onClick={() => onStage(next.id, next.minutes)} className={`${buttonClass} bg-[#2a2a2a] hover:bg-[#3a3a3a]`}>
                                Next: {next.label}
                            </button>
                        )}
                        {live.startedAt && !next && (
                            <button
                                type="button"
                                onClick={() => { if (window.confirm(confirmStart ? "Finish the interview? The candidate can no longer change their work. To reopen it, choose any stage." : "Finish your practice? You can still change your work.")) onStage("DONE"); }}
                                className={`${buttonClass} bg-[#2a2a2a] hover:bg-[#3a3a3a]`}
                            >
                                Finish
                            </button>
                        )}
                    </>
                )}
                {callView?.on && (
                    <>
                        <button type="button" aria-label="Smaller text" title="Smaller text" disabled={!callView.smaller} onClick={callView.smaller} className={`${buttonClass} hover:bg-[#2a2a2a] disabled:opacity-40`}>
                            <AArrowDown className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button type="button" aria-label="Larger text" title="Larger text" disabled={!callView.larger} onClick={callView.larger} className={`${buttonClass} hover:bg-[#2a2a2a] disabled:opacity-40`}>
                            <AArrowUp className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </>
                )}
                {callView && <button
                    type="button"
                    aria-pressed={callView.on}
                    title="Large, light text and fewer buttons, for sharing your screen"
                    onClick={() => callView.toggle(!callView.on)}
                    className={`${buttonClass} flex items-center gap-1.5 border border-[#3a3a3a] ${callView.on ? "bg-[#3a3a3a] text-white" : "hover:bg-[#2a2a2a] hover:text-white"}`}
                >
                    <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" /> Call view
                </button>}
                {tools && (
                    <button
                        id="iv-panel-toggle"
                        type="button"
                        aria-expanded={tools.open}
                        aria-controls="iv-panel"
                        onClick={tools.onToggle}
                        className={`${buttonClass} flex items-center gap-1.5 border border-[#3a3a3a] ${tools.open ? "bg-[#3a3a3a] text-white" : "hover:bg-[#2a2a2a] hover:text-white"}`}
                    >
                        <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" /> {tools.label}
                    </button>
                )}
            </div>
        </section>
    );
}
