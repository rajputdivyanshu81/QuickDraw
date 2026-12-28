"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { aiStatus, formatDate, phaseOf } from "@/lib/interview-labels";
import type { Interview, VoiceMinutes } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";
import { PauseAi } from "./PauseAi";

export const AI_EXPLANATION =
    "An AI asks the candidate questions by voice, about their board, notes and code. Only interviewers can turn it on, and it uses your AI key. The candidate joins with one click. It hears only the candidate.";

export function Switch({ checked, onChange, label, description, disabled }: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label: string;
    description?: string;
    disabled?: boolean;
}) {
    return (
        <label className="iv-switch">
            <input
                type="checkbox"
                role="switch"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
            />
            <span className="iv-switch-track" aria-hidden="true" />
            <span className="iv-switch-text">
                <strong>{label}</strong> <span className="iv-switch-state">{checked ? "On" : "Off"}</span>
                {description && <small>{description}</small>}
            </span>
        </label>
    );
}

/** In a new tab, because leaving the room would also end the calls in it. */
export const NoKey = () => <>No AI key in this browser. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></>;

/** Until when the minutes last. The server counts whole ones, so each answer means a slightly other moment. The first one stays. */
function useVoiceEnd(voice: VoiceMinutes | null | undefined) {
    const [end, setEnd] = useState<number | null>(null);
    useEffect(() => {
        if (!voice) return;
        const next = Date.now() + voice.minutes * 60_000;
        setEnd((old) => (old !== null && Math.abs(next - old) <= 60_000 ? old : next));
    }, [voice]);
    return end;
}

function Need({ met, children }: { met: boolean; children: ReactNode }) {
    return (
        <li className="flex gap-2">
            {met
                ? <Check size={16} aria-label="Ready" className="mt-0.5 shrink-0 text-live" />
                : <X size={16} aria-label="Missing" className="mt-0.5 shrink-0 text-warn" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
        </li>
    );
}

/** Turns the AI interviewer on or off in a company interview, and says what it still needs. Only for interviewers. */
export function AiSwitch({ roomId, interview, problem, place, onChange, onFailed }: {
    roomId: string;
    interview: Pick<Interview, "aiEnabled" | "aiPaused" | "voice" | "startedAt" | "endedAt">;
    /** The name of the problem. null: none was chosen, and none is shown. */
    problem: string | null;
    /** Only the room has the call with the AI, and not the interviewer's own window or the page of the interview. */
    place: "room" | "window" | "page";
    onChange: (change: Partial<Pick<Interview, "aiEnabled" | "aiPaused">>) => void;
    /** Fetch the real setting. A request that timed out may still have worked. */
    onFailed: () => void;
}) {
    const api = useInterviewsApi();
    const { active: key } = useAiSettings();
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<{ error: unknown; wanted: boolean } | null>(null);
    const [pauseUnsure, setPauseUnsure] = useState(false);
    const { aiEnabled, aiPaused, voice } = interview;
    const voiceEnd = useVoiceEnd(voice);

    const change = async (wanted: boolean) => {
        setBusy(true);
        try {
            const { aiEnabled, aiPaused } = await api.setAi(roomId, wanted);
            onChange({ aiEnabled, aiPaused });
            // Not before: until the server answers, the AI may still be in the call.
            setFailure(null);
        } catch (error) {
            setFailure({ error, wanted });
            onFailed();
        } finally {
            setBusy(false);
        }
    };

    // After a failed "off" the AI may still be in the call, whatever the server has saved.
    // Showing "off" would be wrong, and the next click would turn it back on.
    const mayStillBeOn = failure?.wanted === false;
    const isOn = aiEnabled || mayStillBeOn;

    const phase = phaseOf(interview);
    const isRunning = phase === "running";
    const onPage = place === "page";
    // A room that is open does not hear of what is changed on the page. Turning it off works there, because that closes the call.
    const whyNotOn = voice === null
        ? "This server has no AI voice, so the AI interviewer cannot come."
        : phase === "finished"
            ? "The interview is finished."
            : onPage && isRunning ? "The interview is running. Turn it on in the room, in Interviewer tools." : null;

    return (
        <div>
            <Switch
                label="AI interviewer"
                description={isOn || whyNotOn ? undefined : AI_EXPLANATION}
                checked={isOn}
                disabled={busy || (!isOn && whyNotOn !== null)}
                onChange={change}
            />
            {/* An "on" whose answer got lost may have worked */}
            {failure && !(failure.wanted && aiEnabled) && <ErrorNote error={failure.error} />}
            {mayStillBeOn && (
                <button type="button" className="iv-link" disabled={busy} onClick={() => change(false)}>Turn it off again</button>
            )}
            {/* Always there, so that screen readers say what changes in it */}
            <p role="status" className="iv-hint">
                {aiEnabled
                    ? !pauseUnsure && aiStatus({ phase, paused: aiPaused, hasProblem: problem !== null, hasKey: key !== null, voice })
                    : !isOn && whyNotOn}
            </p>
            {aiEnabled && voice !== null && (phase === "before" || (isRunning && !onPage)) && (
                <>
                    <ul aria-label="What the AI interviewer needs" className="mt-2 grid gap-1 text-sm">
                        <Need met={key !== null}>{key ? "Your AI key" : <NoKey />}</Need>
                        <Need met={problem !== null}>{problem === null ? "Show a problem first" : `Problem: ${problem}`}</Need>
                        {voice && voiceEnd !== null && (
                            <Need met={!voice.again}>
                                {voice.again
                                    ? `No voice minutes left. New ones come on ${formatDate(voice.again)}.`
                                    : isRunning
                                        ? `Voice minutes: until ${new Date(voiceEnd).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
                                        : `Voice minutes: enough for ${voice.minutes} minutes`}
                            </Need>
                        )}
                    </ul>
                    {isRunning && place === "window" && problem !== null && !voice?.again && (
                        <p className="iv-hint">This window has no AI call. Somebody has to press <b>Listen in</b> in the window of the room, or the AI has no key.</p>
                    )}
                    {isRunning && (
                        <div className="mt-3">
                            <PauseAi roomId={roomId} paused={aiPaused} onChange={(aiPaused) => onChange({ aiPaused })} onUnsure={setPauseUnsure} />
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
