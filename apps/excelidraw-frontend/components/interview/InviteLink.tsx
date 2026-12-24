"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, interviewRoomPath, interviewTitle } from "@/lib/interview-labels";
import { invitationSubject, invitationText } from "@repo/common/invitation";
import type { Interview, InviteRole, NewInvite } from "@/lib/interviews-api";
import { inviteUrl } from "@/lib/invite-token";
import { calendarUrl, mailtoUrl } from "@/lib/schedule";

/** The longest the server accepts. For a planned interview it makes the link last until the day after. */
export const INVITE_HOURS = 168;
/** Some email apps on Windows cut a longer address */
const LONG_MAILTO = 2000;

export interface ReadyInvite { id: string; role: InviteRole; url: string; expiresAt: string }

export const readyInvite = ({ id, role, expiresAt, token }: NewInvite): ReadyInvite =>
    ({ id, role, expiresAt, url: inviteUrl(window.location.origin, token) });

/** A new link with everything needed to send it. Only shown once, because the server keeps just a hash of it. */
export function InviteLink({ invite: { role, url, expiresAt }, interview }: { invite: ReadyInvite; interview: Interview }) {
    const input = useRef<HTMLInputElement>(null);
    const [copied, setCopied] = useState<"link" | "blocked" | null>(null);
    const name = `${ROLE_LABELS[role]} link`;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied("link");
        } catch {
            // The browser may refuse. Select the text so Ctrl+C works.
            input.current?.select();
            setCopied("blocked");
        }
    };

    return (
        <div className="iv-new-link">
            <p><strong>{name} ready.</strong> Copy it now. We can&apos;t show it again after you leave this page.</p>
            <div className="iv-row">
                <input ref={input} className="iv-input" readOnly value={url} aria-label={`${ROLE_LABELS[role]} invite link`} onFocus={(e) => e.target.select()} />
                <button type="button" className="qd-btn" onClick={copy}>{copied === "link" ? "Copied" : "Copy link"}</button>
            </div>
            <p className="iv-hint">It works once, until {formatDate(expiresAt)}.</p>
            {copied === "blocked" && <Blocked />}
            {role === "CANDIDATE" && <Invitation url={url} expiresAt={expiresAt} interview={interview} />}
        </div>
    );
}

const Blocked = () => <p role="alert" className="iv-hint">Your browser blocked copying. The text is selected, so press Ctrl+C or Cmd+C.</p>;

function Invitation({ url, expiresAt, interview }: { url: string; expiresAt: string; interview: Interview }) {
    const id = useId();
    const api = useInterviewsApi();
    const { roomId, startsAt } = interview;
    // Without video calls on this server, the invitation must not promise one
    const { data: call } = useLoad(useCallback(() => api.callInfo(roomId), [api, roomId]));
    const area = useRef<HTMLTextAreaElement>(null);
    const [edited, setEdited] = useState<string | null>(null);
    const [copied, setCopied] = useState<"text" | "blocked" | null>(null);
    const text = edited ?? invitationText({ url, interview, expiresAt, videoCall: call?.available !== false });
    const mail = mailtoUrl({ to: interview.candidateEmail ?? "", subject: invitationSubject(interview), text });

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied("text");
        } catch {
            area.current?.select();
            setCopied("blocked");
        }
    };

    return (
        <div className="iv-invitation">
            <label className="iv-label" htmlFor={`${id}-text`}>Invitation</label>
            <p id={`${id}-hint`} className="iv-hint">Change anything before you send it. If you use Meet or Zoom, say so here and add your link.</p>
            <textarea ref={area} id={`${id}-text`} className="iv-input" rows={12} aria-describedby={`${id}-hint`} value={text} onChange={(e) => { setEdited(e.target.value); setCopied(null); }} />
            {!text.includes(url) && <p role="alert" className="iv-hint iv-note">The invite link is no longer in this text. The candidate needs it to join.</p>}
            <div className="iv-row iv-send">
                <button type="button" className="qd-btn qd-btn-small" onClick={copy}>{copied === "text" ? "Copied" : "Copy invitation"}</button>
                <a className="qd-btn qd-btn-quiet qd-btn-small" href={mail}>Open in email</a>
                {startsAt && (
                    <a
                        className="qd-btn qd-btn-quiet qd-btn-small"
                        href={calendarUrl({ title: interviewTitle(interview), startsAt, minutes: interview.roundMinutes, roomUrl: new URL(interviewRoomPath(roomId), url).href })}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Add to Google Calendar
                    </a>
                )}
            </div>
            {copied === "blocked" && <Blocked />}
            {mail.length > LONG_MAILTO && <p className="iv-hint">This is a long text. If your email app cuts it, use Copy invitation instead.</p>}
        </div>
    );
}
