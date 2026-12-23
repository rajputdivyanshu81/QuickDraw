"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { errorMessage, InterviewApiError, type Guide, type LiveInterview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

/** The follow-ups revealed so far. Safe to show to candidates. */
export function FollowUpList({ followUps }: { followUps: string[] }) {
    return <ol className="iv-followups">{followUps.map((text, i) => <li key={i}>{text}</li>)}</ol>;
}

interface RevealProps {
    roomId: string;
    interview: LiveInterview;
    onRevealed: (change: Pick<LiveInterview, "revealedHints" | "followUps">) => void;
    refresh: () => Promise<unknown>;
}

function useReveal({ roomId, interview: { revealedHints }, onRevealed, refresh }: RevealProps) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const reveal = async () => {
        setBusy(true);
        setError(null);
        try {
            const { revealedHints: count, followUps: texts } = await api.revealHint(roomId, revealedHints);
            onRevealed({ revealedHints: count, followUps: texts });
        } catch (e) {
            setError(e);
            // Someone else revealed one. Show it and let the person decide again.
            if (e instanceof InterviewApiError && e.status === 409) await refresh();
        } finally {
            setBusy(false);
        }
    };
    return { busy, error, reveal };
}

/** For the stage bar: gives the room its next requirement. Nothing once all are revealed. */
export function RevealButton(props: RevealProps) {
    const { busy, error, reveal } = useReveal(props);
    const { revealedHints, followUpCount } = props.interview;
    if (revealedHints >= followUpCount) return null;
    return (
        <span className="flex items-center gap-2 shrink-0">
            <button
                type="button"
                disabled={busy}
                onClick={reveal}
                className="rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
                {busy ? "Revealing…" : revealedHints ? "Reveal another requirement" : "Reveal requirement"}
            </button>
            {error !== null && <span role="alert" className="text-xs whitespace-nowrap text-red-400">{errorMessage(error)}</span>}
        </span>
    );
}

/** Lets the interviewer reveal follow-ups one at a time. HLD problems have none. */
export function FollowUpControl({ next, ...props }: RevealProps & {
    /** The one that comes next, from the interviewer guide. */
    next: Guide["followUps"][number] | undefined;
}) {
    const { busy, error, reveal } = useReveal(props);
    const { revealedHints, followUps, followUpCount } = props.interview;
    if (followUpCount === 0) return null;
    const allRevealed = revealedHints >= followUpCount;

    return (
        <section className="iv-panel-section" aria-labelledby="iv-follow-title">
            <h3 id="iv-follow-title">Follow-ups</h3>
            <p className="iv-hint" role="status">{Math.min(revealedHints, followUpCount)} of {followUpCount} revealed to the room.</p>
            {followUps.length > 0 && <FollowUpList followUps={followUps} />}
            {!allRevealed && next && (
                <div className="iv-next">
                    <p><strong>Next:</strong> {next.prompt}</p>
                    {next.lookFor && <p className="iv-hint">Look for: {next.lookFor}</p>}
                </div>
            )}
            {error !== null && <ErrorNote error={error} />}
            <button type="button" className="iv-btn iv-btn-quiet" disabled={busy || allRevealed} onClick={reveal}>
                {busy ? "Revealing…" : allRevealed ? "All follow-ups revealed" : "Reveal the next follow-up"}
            </button>
        </section>
    );
}
