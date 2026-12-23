"use client";

import { useCallback, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, interviewRoomPath, problemTitle } from "@/lib/interview-labels";
import { canControl, type Interview, type Member, type Note, type Review } from "@/lib/interviews-api";
import { AiSwitch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";
import { InviteManager } from "./InviteManager";
import { ReviewCard } from "./ReviewCard";

interface Loaded { interview: Interview; reviews: Review[]; members?: Member[]; notes: Note[] }

export function InterviewDetail({ roomId }: { roomId: string }) {
    const api = useInterviewsApi();
    const { userId } = useAuth();
    const load = useCallback(async (): Promise<Loaded> => {
        const details = await api.get(roomId);
        // Only ask for the report when this role may have it. The server checks as well.
        return canControl(details.interview.role) ? api.report(roomId) : { ...details, notes: [] };
    }, [api, roomId]);
    const { data, setData, error, reload } = useLoad(load);

    // People come back here from the room, where notes, scores and members change.
    useEffect(() => {
        const reloadWhenShown = () => { if (!document.hidden) void reload(); };
        document.addEventListener("visibilitychange", reloadWhenShown);
        return () => document.removeEventListener("visibilitychange", reloadWhenShown);
    }, [reload]);

    const back = <Link href="/interviews" className="iv-back">All interviews</Link>;
    if (!data) {
        return (
            <>
                {back}
                {error !== null
                    ? <><h1>Interview</h1><ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} /></>
                    : <p role="status" className="iv-empty">Loading the interview…</p>}
            </>
        );
    }

    const { interview, members = [], notes, reviews } = data;
    const inCharge = canControl(interview.role);
    const isCompany = interview.mode === "company";

    return (
        <>
            {back}
            <div className="iv-title">
                <div>
                    <h1>{problemTitle(interview)}</h1>
                    <p className="iv-lead">
                        {[interview.track, isCompany ? "Company interview" : "Solo practice", `created ${formatDate(interview.createdAt)}`]
                            .filter(Boolean).join(", ")}. You are the {ROLE_LABELS[interview.role].toLowerCase()}.
                    </p>
                </div>
                <Link href={interviewRoomPath(roomId)} className="qd-btn">Open the room</Link>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} />}

            {!inCharge && (
                <section aria-labelledby="iv-feedback-title">
                    <h2 id="iv-feedback-title">Feedback</h2>
                    {reviews.length === 0
                        ? <p className="iv-empty">Nothing has been shared with you yet.</p>
                        : reviews.map((review) => <ReviewCard key={review.id} review={review} />)}
                </section>
            )}

            {inCharge && (
                <div className="iv-columns">
                    <div>
                        {isCompany && <InviteManager roomId={roomId} />}

                        <section aria-labelledby="iv-scores-title">
                            <h2 id="iv-scores-title">{isCompany ? "Scorecards" : "Feedback"}</h2>
                            {reviews.length === 0 && (
                                <p className="iv-empty">
                                    {isCompany
                                        ? "No scorecards yet. Fill yours in from Interviewer tools inside the room."
                                        : "No feedback yet."}
                                </p>
                            )}
                            {reviews.map((review) => (
                                <ReviewCard
                                    key={review.id}
                                    review={review}
                                    isMine={review.authorId === userId}
                                    // The owner may share any review. Interviewers may share AI ones and their own.
                                    sharing={isCompany ? {
                                        roomId,
                                        allowed: interview.role === "OWNER" || review.author === "AI" || review.authorId === userId,
                                        onDone: reload,
                                    } : undefined}
                                />
                            ))}
                        </section>

                        {isCompany && (
                            <section aria-labelledby="iv-report-notes-title">
                                <h2 id="iv-report-notes-title">Private notes</h2>
                                <p className="iv-lead">Never shown to the candidate. Edit yours from Interviewer tools inside the room.</p>
                                {notes.every((note) => !note.body.trim()) && <p className="iv-empty">No notes yet.</p>}
                                {notes.filter((note) => note.body.trim()).map((note) => (
                                    <article key={note.authorId} className="iv-entry">
                                        <h3>{note.authorName ?? "Interviewer"}{note.authorId === userId && " (you)"}</h3>
                                        <small>Saved {formatDate(note.updatedAt)}</small>
                                        <p className="iv-text">{note.body}</p>
                                    </article>
                                ))}
                            </section>
                        )}
                    </div>

                    <div>
                        <section aria-labelledby="iv-ai-title">
                            <h2 id="iv-ai-title">AI</h2>
                            <AiSwitch
                                roomId={roomId}
                                enabled={interview.aiEnabled}
                                onChange={(aiEnabled) => setData((d) => d && { ...d, interview: { ...d.interview, aiEnabled } })}
                                onFailed={reload}
                            />
                        </section>
                        <section aria-labelledby="iv-members-title">
                            <h2 id="iv-members-title">People</h2>
                            <ul className="iv-list">
                                {members.map((member) => (
                                    <li key={member.userId}>
                                        <span>{member.name ?? "No name"}{member.userId === userId && " (you)"}</span>
                                        <span className="iv-tag">{ROLE_LABELS[member.role]}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                </div>
            )}
        </>
    );
}
