"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { Popover } from "@/components/Popover";
import { useInterviewsApi, type Upcoming } from "@/hooks/useInterviews";
import { ROLE_LABELS, hasQuestion, interviewRoomPath, interviewTitle, problemTitle } from "@/lib/interview-labels";
import { canControl, type Interview } from "@/lib/interviews-api";
import { bySoonest, dayLabel, isForgotten, isJoinable, phaseOf, startsIn, timeLabel, type Phase } from "@/lib/schedule";
import { CancelInterview } from "./CancelInterview";
import { EditInterview } from "./EditInterview";
import { ErrorNote } from "./ErrorNote";
import { INVITE_HOURS, InviteLink, readyInvite, type ReadyInvite } from "./InviteLink";
import { SendInvitation, canSend } from "./SendInvitation";

const PHASES: Record<Phase, string> = {
    ahead: "", open: "Open now", running: "In progress", late: "Not started, its time is over", untimed: "Not started",
    finished: "Finished", cancelled: "Cancelled",
};

/** Interviews to come, by day. Those without a time are at the end. */
export function UpcomingList({ interviews, now, upcoming }: { interviews: Interview[]; now: number; upcoming: Upcoming }) {
    const days = new Map<string, Interview[]>();
    for (const interview of [...interviews].sort(bySoonest)) {
        const day = interview.startsAt ? dayLabel(Date.parse(interview.startsAt), now) : "No fixed time";
        days.set(day, [...(days.get(day) ?? []), interview]);
    }
    return [...days].map(([day, group]) => (
        <div key={day}>
            <h3 className="iv-group">{day}</h3>
            <ul className="iv-list">
                {group.map((interview) => <InterviewRow key={interview.roomId} interview={interview} now={now} upcoming={upcoming} />)}
            </ul>
        </div>
    ));
}

/** Still worth a place under "Coming up" or "Booked" */
export const isWaiting = (now: number) => (interview: Interview) => !isForgotten(interview, now);

function InterviewRow({ interview, now, upcoming }: { interview: Interview; now: number; upcoming: Upcoming }) {
    const api = useInterviewsApi();
    const [open, setOpen] = useState<"edit" | "cancel" | "send" | null>(null);
    const [invite, setInvite] = useState<ReadyInvite | null>(null);
    const [inviting, setInviting] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const { roomId, startsAt } = interview;
    const phase = phaseOf(interview, now);
    const at = startsAt ? Date.parse(startsAt) : null;
    const host = canControl(interview.role);
    const title = interviewTitle(interview);
    const about = [
        host ? interview.candidateName ?? interview.candidateEmail ?? "No candidate yet" : `You are the ${ROLE_LABELS[interview.role].toLowerCase()}`,
        host && (hasQuestion(interview) ? problemTitle(interview) : "No question yet"),
        `${interview.roundMinutes} min`,
        PHASES[phase],
    ].filter(Boolean).join(", ");

    const makeInvite = async () => {
        setInviting(true);
        setError(null);
        try {
            setInvite(readyInvite(await api.createInvite(roomId, { role: "CANDIDATE", expiresInHours: INVITE_HOURS })));
        } catch (e) {
            setError(e);
        } finally {
            setInviting(false);
        }
    };

    return (
        <li className="iv-booked">
            <div className="iv-booked-when">
                {at === null ? "Any time" : <time dateTime={startsAt!}>{timeLabel(at)}</time>}
                {at !== null && at > now && <small>{startsIn(at, now)}</small>}
            </div>
            <Link href={`/interviews/${roomId}`} className="iv-booked-what"><strong>{title}</strong><small>{about}</small></Link>
            <div className="iv-booked-do">
                {phase !== "cancelled" && !interview.roomClosed && (
                    <Link href={interviewRoomPath(roomId)} aria-label={isJoinable(phase) ? `Join ${title}` : `Open the room of ${title}`} className={`qd-btn qd-btn-small ${isJoinable(phase) ? "" : "qd-btn-quiet"}`}>
                        {isJoinable(phase) ? "Join" : "Open"}
                    </Link>
                )}
                {host && !interview.startedAt && phase !== "cancelled" && (
                    <Popover title={`More for ${title}`} button={<MoreHorizontal size={20} aria-hidden="true" />} className="qd-icon-btn">
                        {(close) => (
                            <div className="rm-menu">
                                <button type="button" onClick={() => { close(); setOpen("edit"); }}>Edit</button>
                                {canSend(interview) && <button type="button" onClick={() => { close(); setOpen("send"); }}>Send invitation by email</button>}
                                <button type="button" onClick={() => { close(); void makeInvite(); }}>Copy invitation (new link)</button>
                                <button type="button" onClick={() => { close(); setOpen("cancel"); }}>Cancel interview</button>
                            </div>
                        )}
                    </Popover>
                )}
            </div>
            {(open === "cancel" || phase === "cancelled") && host && (
                <CancelInterview
                    interview={interview}
                    onDone={(cancelledAt) => { setOpen(null); setInvite(null); return upcoming.setCancelledAt(interview, cancelledAt); }}
                    onKeep={() => setOpen(null)}
                />
            )}
            {open === "send" && canSend(interview) && (
                <div className="iv-booked-more" role="group" aria-label={`Email the invitation to ${title}`}>
                    <SendInvitation interview={interview} onSent={upcoming.reload} />
                    <button type="button" className="iv-link" onClick={() => setOpen(null)}>Close</button>
                </div>
            )}
            {inviting && <p role="status" className="iv-booked-more iv-hint">Making a new link…</p>}
            {error !== null && <div className="iv-booked-more"><ErrorNote error={error} onRetry={makeInvite} returnTo="/interviews/schedule" /></div>}
            {invite && phase !== "cancelled" && (
                <div className="iv-booked-more" role="group" aria-label={`Invitation to ${title}`}>
                    <InviteLink key={invite.id} invite={invite} interview={interview} />
                    <button type="button" className="iv-link" onClick={() => setInvite(null)}>Hide the invitation</button>
                </div>
            )}
            {open === "edit" && <EditInterview interview={interview} onClose={() => setOpen(null)} onSaved={upcoming.reload} />}
        </li>
    );
}
