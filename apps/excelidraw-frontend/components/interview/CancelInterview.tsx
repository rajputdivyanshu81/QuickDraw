"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import type { Interview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

/** Asks before cancelling, or undoes it at once. */
export function CancelInterview({ interview, onDone, onKeep }: {
    interview: Pick<Interview, "roomId" | "cancelledAt">;
    onDone: (cancelledAt: string | null) => unknown;
    /** Closes the question without cancelling */
    onKeep: () => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const cancelled = !!interview.cancelledAt;

    const change = async () => {
        setBusy(true);
        setError(null);
        try {
            const { interview: saved } = await api.setCancelled(interview.roomId, !cancelled);
            await onDone(saved.cancelledAt);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="iv-confirm">
            {cancelled
                ? (
                    <p className="iv-row">
                        <span>This interview is cancelled. The candidate cannot join the call.</span>
                        <button type="button" className="iv-link" disabled={busy} onClick={change}>{busy ? "One moment…" : "Undo cancel"}</button>
                    </p>
                )
                : (
                    <p className="iv-row">
                        <span>Cancel this interview? We do not tell the candidate, so let them know. You can undo this.</span>
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={change}>{busy ? "Cancelling…" : "Yes, cancel it"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={onKeep}>Keep it</button>
                    </p>
                )}
            {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
        </div>
    );
}
