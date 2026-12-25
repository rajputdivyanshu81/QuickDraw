"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate } from "@/lib/interview-labels";
import type { Interview, Invite, InviteRole } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";
import { InviteLink, readyInvite, type ReadyInvite } from "./InviteLink";

const EXPIRY_OPTIONS = [
    { hours: 24, label: "1 day" },
    { hours: 72, label: "3 days" },
    { hours: 168, label: "7 days" },
];

const isExpired = (invite: Invite) => new Date(invite.expiresAt).getTime() <= Date.now();

function inviteStatus(invite: Invite) {
    if (invite.usedAt) return `Used ${formatDate(invite.usedAt)}`;
    return `${isExpired(invite) ? "Expired" : "Not used yet. Expires"} ${formatDate(invite.expiresAt)}`;
}

export function InviteManager({ roomId, interview, firstRole = "CANDIDATE" }: { roomId: string; interview: Interview; firstRole?: InviteRole }) {
    const api = useInterviewsApi();
    const load = useCallback(() => api.listInvites(roomId), [api, roomId]);
    const { data, error, reload } = useLoad(load);
    const [role, setRole] = useState(firstRole);
    const [expiresInHours, setExpiresInHours] = useState(72);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState<unknown>(null);
    /** Links made on this visit. The server cannot show them again. */
    const [links, setLinks] = useState<ReadyInvite[]>([]);
    const [confirming, setConfirming] = useState<string | null>(null);

    // An emailed invitation adds a link, and a new address for the candidate stops it
    const { invitedAt } = interview;
    const listedFor = useRef(invitedAt);
    useEffect(() => {
        if (listedFor.current === invitedAt) return;
        listedFor.current = invitedAt;
        void reload();
    }, [invitedAt, reload]);

    const create = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setActionError(null);
        try {
            const invite = await api.createInvite(roomId, { role, expiresInHours });
            setLinks((current) => [readyInvite(invite), ...current]);
            await reload();
        } catch (e) {
            setActionError(e);
        } finally {
            setBusy(false);
        }
    };

    const revoke = async (id: string) => {
        setBusy(true);
        setActionError(null);
        try {
            await api.revokeInvite(roomId, id);
            setLinks((current) => current.filter((link) => link.id !== id));
        } catch (e) {
            setActionError(e);
        }
        // Also after an error, which often means someone has just used or removed it.
        await reload();
        setConfirming(null);
        setBusy(false);
    };

    return (
        <section aria-labelledby="iv-invites-title">
            <h2 id="iv-invites-title">Invite people</h2>
            <p className="iv-lead">Each link works once, for one person.</p>
            <form className="iv-invite-form" onSubmit={create}>
                <div>
                    <label className="iv-label" htmlFor="iv-invite-role">Invite as</label>
                    <select id="iv-invite-role" className="iv-input" value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
                        <option value="CANDIDATE">Candidate</option>
                        <option value="INTERVIEWER">Interviewer</option>
                    </select>
                </div>
                <div>
                    <label className="iv-label" htmlFor="iv-invite-expiry">Link expires in</label>
                    <select id="iv-invite-expiry" className="iv-input" value={expiresInHours} onChange={(e) => setExpiresInHours(Number(e.target.value))}>
                        {EXPIRY_OPTIONS.map(({ hours, label }) => <option key={hours} value={hours}>{label}</option>)}
                    </select>
                </div>
                <button type="submit" className="qd-btn" disabled={busy}>Create link</button>
            </form>
            {role === "INTERVIEWER" && (
                <p className="iv-hint">Interviewers can read all notes and scorecards, invite people, and turn the AI on or off.</p>
            )}
            {actionError !== null && <ErrorNote error={actionError} returnTo={`/interviews/${roomId}`} />}

            <div role="status">
                {links.map((link) => (
                    // A new time for the interview can make a link last longer
                    <InviteLink key={link.id} invite={{ ...link, expiresAt: data?.invites.find(({ id }) => id === link.id)?.expiresAt ?? link.expiresAt }} interview={interview} />
                ))}
            </div>

            {!data && !error && <p role="status" className="iv-empty">Loading invite links…</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} />}
            {data?.invites.length === 0 && <p className="iv-empty">No links yet. Create one for your candidate.</p>}
            {data && data.invites.length > 0 && (
                <ul className="iv-list">
                    {data.invites.map((invite) => (
                        <li key={invite.id}>
                            <span>
                                <strong>{ROLE_LABELS[invite.role]} link{invite.emailed && ", sent by email"}</strong>
                                <small>{inviteStatus(invite)}</small>
                            </span>
                            {!invite.usedAt && (confirming === invite.id
                                ? (
                                    <span className="iv-row">
                                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={() => revoke(invite.id)}>
                                            {isExpired(invite) ? "Yes, remove it" : "Yes, stop this link"}
                                        </button>
                                        <button type="button" className="iv-link" disabled={busy} onClick={() => setConfirming(null)}>Keep it</button>
                                    </span>
                                )
                                : (
                                    <button
                                        type="button"
                                        className="iv-link"
                                        disabled={busy}
                                        aria-label={`Revoke ${ROLE_LABELS[invite.role].toLowerCase()} link created ${formatDate(invite.createdAt)}`}
                                        onClick={() => setConfirming(invite.id)}
                                    >
                                        Revoke
                                    </button>
                                ))}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
