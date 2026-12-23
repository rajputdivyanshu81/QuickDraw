"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { InterviewApiError, type Guide, type LiveInterview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

/** The follow-ups revealed so far. Safe to show to candidates. */
export function FollowUpList({ followUps }: { followUps: string[] }) {
    return <ol className="iv-followups">{followUps.map((text, i) => <li key={i}>{text}</li>)}</ol>;
}

/** Lets the interviewer reveal follow-ups one at a time. HLD problems have none. */
export function FollowUpControl({ roomId, interview, next, onRevealed, refresh }: {
    roomId: string;
    interview: LiveInterview;
    /** The one that comes next, from the interviewer guide. */
    next: Guide["followUps"][number] | undefined;
    onRevealed: (change: Pick<LiveInterview, "revealedHints" | "followUps">) => void;
    refresh: () => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const { revealedHints, followUps, followUpCount } = interview;
    if (followUpCount === 0) return null;
    const allRevealed = revealedHints >= followUpCount;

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

    return (
        <section className="iv-panel-section" aria-labelledby="iv-follow-title">
            <h3 id="iv-follow-title">Follow-ups</h3>
            <p className="iv-hint" role="status">{Math.min(revealedHints, followUpCount)} of {followUpCount} revealed to the room.</p>
            {followUps.length > 0 && <FollowUpList followUps={followUps} />}
            {!allRevealed && next && (
                <div className="iv-next">
                    <p><strong>Next:</strong> {next.prompt}</p>
                    <p className="iv-hint">Look for: {next.lookFor}</p>
                </div>
            )}
            {error !== null && <ErrorNote error={error} />}
            <button type="button" className="iv-btn iv-btn-quiet" disabled={busy || allRevealed} onClick={reveal}>
                {busy ? "Revealing…" : allRevealed ? "All follow-ups revealed" : "Reveal the next follow-up"}
            </button>
        </section>
    );
}
