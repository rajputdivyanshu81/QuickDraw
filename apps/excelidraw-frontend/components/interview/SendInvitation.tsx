"use client";

import { useState } from "react";
import { remindersLeft } from "@repo/common/invitation";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import type { Interview, Told } from "@/lib/interviews-api";
import { zoneName } from "@/lib/schedule";
import { ErrorNote } from "./ErrorNote";

/** Can QuickDraw email this candidate? Without email on the server nobody sees anything of it. */
export const canSend = ({ canEmail, candidateEmail, startedAt, cancelledAt }: Interview) =>
    !!canEmail && !!candidateEmail && !startedAt && !cancelledAt;

/** Emails the invitation to the saved address, in our own words and with a new link. */
export function SendInvitation({ interview, onSent }: { interview: Interview; onSent: () => unknown }) {
    const api = useInterviewsApi();
    const { roomId, role, candidateEmail, invitedAt, startsAt } = interview;
    const [busy, setBusy] = useState(false);
    /** The address of the email sent from here. Another address needs its own. */
    const [sentTo, setSentTo] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);
    if (!canSend(interview)) return null;

    const send = async () => {
        setBusy(true);
        setError(null);
        setSentTo(null);
        try {
            await api.sendInvitation(roomId, zoneName());
            setSentTo(candidateEmail!);
            void onSent();
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    const justSent = sentTo === candidateEmail;
    const reminders = remindersLeft(startsAt, Date.now()).map(({ name }) => name).join(" and ");
    return (
        <div className="iv-new-link">
            <div role="status">
                {justSent
                    ? <p><strong>On its way to <span className="iv-email">{candidateEmail}</span>.</strong> It can take a few minutes. If it does not arrive, ask them to look in spam, or send the link yourself.</p>
                    : <p>{invitedAt ? <>Invitation sent to <strong className="iv-email">{candidateEmail}</strong> on {formatDate(invitedAt)}.</> : <>Email the invitation to <strong className="iv-email">{candidateEmail}</strong>.</>}</p>}
            </div>
            <p className="iv-hint">
                {!justSent && "They get our standard text with your notes and a new link. To change the text, copy the invitation and send it yourself. "}
                {reminders && `${role === "OWNER" ? "You both" : "The candidate and the owner of this interview"} get a reminder ${reminders} before the start.`}
            </p>
            {!justSent && (
                <div className="iv-row iv-send">
                    <button type="button" className={`qd-btn qd-btn-small ${invitedAt ? "qd-btn-quiet" : ""}`} disabled={busy} onClick={send}>
                        {busy ? "Sending…" : invitedAt ? "Send again" : "Send invitation"}
                    </button>
                </div>
            )}
            {error !== null && <ErrorNote error={error} returnTo={`/interviews/${roomId}`} />}
        </div>
    );
}

/** What to tell the interviewer when the email about a change did not go out. */
export const notTold = (told: Told | undefined) =>
    told === "failed" ? "The email to the candidate could not be sent. Tell them yourself."
        : told === "limit" ? "You reached today's limit for emails, so the candidate was not told and gets no more reminders. Tell them yourself."
            : null;
