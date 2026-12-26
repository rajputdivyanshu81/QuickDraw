"use client";

import { useRef, useState, type FormEvent } from "react";
import type { TeamInviteInfo, TeamRole } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import { teamInviteUrl } from "@/lib/invite-token";
import { zoneName } from "@/lib/schedule";
import { TEAM_ROLE_LABELS, teamPath } from "@/lib/teams";

export function TeamInvites({ teamId, invites, canEmail, onChanged }: {
    teamId: number;
    invites: TeamInviteInfo[];
    /** Without email on the server there are only links to copy */
    canEmail: boolean;
    onChanged: () => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    const [role, setRole] = useState<TeamRole>("MEMBER");
    const [email, setEmail] = useState("");
    const [sentTo, setSentTo] = useState<string | null>(null);
    /** The newest one. The server keeps only a hash, so it cannot show it again. */
    const [link, setLink] = useState<{ id: string; url: string } | null>(null);
    const [copied, setCopied] = useState<"yes" | "blocked" | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const input = useRef<HTMLInputElement>(null);

    const run = async (work: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        setSentTo(null);
        try {
            await work();
        } catch (e) {
            setError(e);
        }
        // Also after an error: somebody may have used or stopped a link just now
        await onChanged();
        setBusy(false);
    };
    const make = () => run(async () => {
        const { id, token } = await api.inviteToTeam(teamId, role);
        setLink({ id, url: teamInviteUrl(window.location.origin, token) });
        setCopied(null);
    });
    const send = (to: string, as: TeamRole) => run(async () => {
        await api.emailTeamInvite(teamId, { email: to, role: as, timeZone: zoneName() });
        setSentTo(to);
        setEmail("");
    });
    const submit = (e: FormEvent) => {
        e.preventDefault();
        void (canEmail ? send(email.trim(), role) : make());
    };
    const stop = (id: string) => run(async () => {
        await api.revokeTeamInvite(teamId, id);
        setLink((current) => (current?.id === id ? null : current));
    });
    const copy = async () => {
        if (!link) return;
        try {
            await navigator.clipboard.writeText(link.url);
            setCopied("yes");
        } catch {
            input.current?.select();
            setCopied("blocked");
        }
    };

    return (
        <section aria-labelledby="tm-invites">
            <h2 id="tm-invites">Invite someone</h2>
            <p className="iv-lead">
                {canEmail ? "We email them a link to join. It works once, for a week." : "Each link works once, for one person, for a week. We don't send it, so send it yourself."}
            </p>
            <form className="iv-form" onSubmit={submit}>
                {canEmail && (
                    <div>
                        <label className="iv-label" htmlFor="tm-email">Email address</label>
                        <input id="tm-email" className="iv-input" type="email" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>
                )}
                <div>
                    <label className="iv-label" htmlFor="tm-role">They join as</label>
                    <select id="tm-role" className="iv-input" aria-describedby="tm-role-hint" value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
                        <option value="MEMBER">Member</option>
                        <option value="ADMIN">Admin</option>
                    </select>
                    <p id="tm-role-hint" className="iv-hint">
                        {role === "ADMIN" ? "Manages people, sees the scores of every round and decides about candidates." : "Interviews, adds candidates and uses the questions of the team."}
                    </p>
                </div>
                <div className="iv-row">
                    <button type="submit" className="qd-btn" disabled={busy}>{busy ? "One moment…" : canEmail ? "Send the invitation" : "Make an invite link"}</button>
                    {canEmail && <button type="button" className="iv-link" disabled={busy} onClick={make}>Make a link to copy instead</button>}
                </div>
            </form>
            {error !== null && <ErrorNote error={error} returnTo={teamPath(teamId)} />}
            <div role="status">
                {sentTo && <p className="iv-hint">The invitation to <strong className="iv-email">{sentTo}</strong> is on its way. If it doesn&apos;t arrive in a few minutes, ask them to look in their spam folder.</p>}
                {link && (
                    <div className="iv-new-link">
                        <p><strong>The link is ready.</strong> Copy it now. We can&apos;t show it again after you leave this page.</p>
                        <div className="iv-row">
                            <input ref={input} className="iv-input" readOnly value={link.url} aria-label="Invite link" onFocus={(e) => e.target.select()} />
                            <button type="button" className="qd-btn" onClick={copy}>{copied === "yes" ? "Copied" : "Copy link"}</button>
                        </div>
                        {copied === "blocked" && <p role="alert" className="iv-hint">Your browser blocked copying. The text is selected, so press Ctrl+C or Cmd+C.</p>}
                    </div>
                )}
            </div>
            {invites.length > 0 && (
                <>
                    <h3 className="iv-group">Not used yet</h3>
                    <ul className="iv-list">
                        {invites.map(({ id, role, expiresAt, email }) => (
                            <li key={id}>
                                <span>
                                    <strong className={email ? "iv-email" : undefined}>{email ?? <>{TEAM_ROLE_LABELS[role]} link{link?.id === id && ", the one above"}</>}</strong>
                                    <small>{email && `${TEAM_ROLE_LABELS[role]}, emailed. `}Works until {formatDate(expiresAt)}</small>
                                </span>
                                <span className="iv-row">
                                    {email && canEmail && <button type="button" className="iv-link" disabled={busy} aria-label={`Send the invitation to ${email} again`} onClick={() => send(email, role)}>Send again</button>}
                                    <button type="button" className="iv-link" disabled={busy} aria-label={email ? `Stop the invitation to ${email}` : `Stop the ${TEAM_ROLE_LABELS[role].toLowerCase()} link that works until ${formatDate(expiresAt)}`} onClick={() => stop(id)}>Stop it</button>
                                </span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}
