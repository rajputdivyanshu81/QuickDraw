"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate } from "@/lib/interview-labels";
import { invitationText } from "@/lib/invitation";
import type { Interview, Invite, InviteRole } from "@/lib/interviews-api";
import { inviteUrl } from "@/lib/invite-token";
import { ErrorNote } from "./ErrorNote";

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

export function InviteManager({ roomId, interview }: { roomId: string; interview: Pick<Interview, "track" | "roundMinutes"> }) {
    const api = useInterviewsApi();
    const load = useCallback(() => api.listInvites(roomId), [api, roomId]);
    const { data, error, reload } = useLoad(load);
    const [role, setRole] = useState<InviteRole>("CANDIDATE");
    const [expiresInHours, setExpiresInHours] = useState(72);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState<unknown>(null);
    /** Links made on this visit. The server cannot show them again. */
    const [links, setLinks] = useState<{ id: string; role: InviteRole; url: string }[]>([]);
    const [confirming, setConfirming] = useState<string | null>(null);

    const create = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setActionError(null);
        try {
            const invite = await api.createInvite(roomId, { role, expiresInHours });
            setLinks((current) => [{ id: invite.id, role: invite.role, url: inviteUrl(window.location.origin, invite.token) }, ...current]);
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
                {links.map((link) => <NewLink key={link.id} role={link.role} url={link.url} message={link.role === "CANDIDATE" ? invitationText({ ...interview, url: link.url }) : undefined} />)}
            </div>

            {!data && !error && <p role="status" className="iv-empty">Loading invite links…</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} />}
            {data?.invites.length === 0 && <p className="iv-empty">No links yet. Create one for your candidate.</p>}
            {data && data.invites.length > 0 && (
                <ul className="iv-list">
                    {data.invites.map((invite) => (
                        <li key={invite.id}>
                            <span>
                                <strong>{ROLE_LABELS[invite.role]} link</strong>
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

function NewLink({ role, url, message }: {
    role: InviteRole;
    url: string;
    /** The link with tips for the candidate. */
    message?: string;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [copied, setCopied] = useState<"link" | "message" | "failed" | null>(null);

    const copy = async (what: "link" | "message") => {
        try {
            await navigator.clipboard.writeText(what === "message" && message ? message : url);
            setCopied(what);
        } catch {
            // The browser may refuse. Select the text so Ctrl+C works.
            input.current?.select();
            setCopied("failed");
        }
    };

    return (
        <div className="iv-new-link">
            <p><strong>{ROLE_LABELS[role]} link ready.</strong> Copy it now. We can't show it again after you leave this page.</p>
            <div className="iv-row">
                <input
                    ref={input}
                    className="iv-input"
                    readOnly
                    value={url}
                    aria-label={`${ROLE_LABELS[role]} invite link`}
                    onFocus={(e) => e.target.select()}
                />
                <button type="button" className="qd-btn" onClick={() => copy("link")}>{copied === "link" ? "Copied" : "Copy"}</button>
            </div>
            {message && (
                <details className="iv-invitation">
                    <summary>Invitation with tips for the candidate</summary>
                    <pre>{message}</pre>
                    <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" onClick={() => copy("message")}>{copied === "message" ? "Copied" : "Copy invitation"}</button>
                </details>
            )}
            {copied === "failed" && <p className="iv-hint">Your browser blocked copying. The link is selected, so press Ctrl+C or Cmd+C.</p>}
        </div>
    );
}
