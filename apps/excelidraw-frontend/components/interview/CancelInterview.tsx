"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import type { Interview, Told } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";
import { notTold } from "./SendInvitation";

/** Asks before cancelling, or undoes it at once. */
export function CancelInterview({ interview, onDone, onKeep }: {
    interview: Pick<Interview, "roomId" | "cancelledAt" | "canEmail" | "invitedAt">;
    onDone: (cancelledAt: string | null) => unknown;
    /** Closes the question without cancelling */
    onKeep: () => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    /** About the last change made here */
    const [told, setTold] = useState<Told>();
    /** Undone, but the candidate still thinks it is cancelled. Closing at once would hide that. */
    const [undone, setUndone] = useState(false);
    const cancelled = !!interview.cancelledAt;
    const emails = !!interview.canEmail && !!interview.invitedAt;

    const change = async () => {
        setBusy(true);
        setError(null);
        try {
            const { interview: saved, told } = await api.setCancelled(interview.roomId, !cancelled);
            setTold(told);
            if (cancelled && notTold(told)) return setUndone(true);
            await onDone(saved.cancelledAt);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    if (undone) {
        return (
            <div className="iv-confirm">
                <p role="alert" className="iv-row">
                    <span>This interview is on again. {notTold(told)}</span>
                    <button type="button" className="iv-link" autoFocus onClick={() => onDone(null)}>OK</button>
                </p>
            </div>
        );
    }
    return (
        <div className="iv-confirm">
            {cancelled
                ? (
                    <p className="iv-row">
                        <span>This interview is cancelled. The candidate cannot join the call.{told === "sent" && " An email to them is on its way."}</span>
                        <button type="button" className="iv-link" disabled={busy} onClick={change}>{busy ? "One moment…" : "Undo cancel"}</button>
                    </p>
                )
                : (
                    <p className="iv-row">
                        <span>{emails ? "Cancel this interview? We email the candidate. You can undo this." : "Cancel this interview? We do not tell the candidate, so let them know. You can undo this."}</span>
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={change}>{busy ? "Cancelling…" : "Yes, cancel it"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={onKeep}>Keep it</button>
                    </p>
                )}
            {notTold(told) && <p role="alert" className="iv-hint iv-note">{notTold(told)}</p>}
            {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
        </div>
    );
}
