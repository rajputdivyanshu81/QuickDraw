"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, hasQuestion, interviewRoomPath, interviewTitle, problemTitle } from "@/lib/interview-labels";
import { canControl, type InterviewDetails, type Report } from "@/lib/interviews-api";
import { fullWhen } from "@/lib/schedule";
import { candidatePath, planNextPath } from "@/lib/teams";
import { AiSwitch } from "./AiSwitch";
import { CancelInterview } from "./CancelInterview";
import { EditInterview } from "./EditInterview";
import { ErrorNote } from "./ErrorNote";
import { InviteManager } from "./InviteManager";
import { People } from "./People";
import { RoomRecordings } from "./RecordingList";
import { ReviewCard } from "./ReviewCard";
import { SendInvitation } from "./SendInvitation";
import { WorkReport } from "./WorkReport";

type Loaded = InterviewDetails & { report?: Report };

export function InterviewDetail({ roomId }: { roomId: string }) {
    const api = useInterviewsApi();
    const { userId } = useAuth();
    const load = useCallback(async (): Promise<Loaded> => {
        const details = await api.get(roomId);
        // Only ask for the report when this role may have it. The server checks as well.
        if (!canControl(details.interview.role)) return details;
        const report = await api.report(roomId);
        // Only the first answer has the voice minutes
        return { ...report, interview: { ...report.interview, voice: details.interview.voice }, report };
    }, [api, roomId]);
    const { data, setData, error, reload } = useLoad(load);
    const [open, setOpen] = useState<"edit" | "cancel" | null>(null);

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

    const { interview, members = [], reviews, scoreFirst, report } = data;
    const notes = report?.notes ?? [];
    const inCharge = canControl(interview.role);
    const isCompany = interview.mode === "company";
    // Older interviews are called after their question, so naming it again would only repeat it
    const question = inCharge && isCompany && (!hasQuestion(interview) ? "No question yet" : interview.title ? `Question: ${problemTitle(interview)}` : null);
    const canPlan = inCharge && isCompany && !interview.startedAt && !interview.endedAt;

    return (
        <>
            {back}
            <div className="iv-title">
                <div>
                    <h1>{interviewTitle(interview)}</h1>
                    {interview.startsAt && <p className="iv-plan">{fullWhen(interview.startsAt)}</p>}
                    <p className="iv-lead">
                        {[interview.track, isCompany ? "Company interview" : "Solo practice", interview.roundMinutes ? `${interview.roundMinutes} minutes` : "no timer", `created ${formatDate(interview.createdAt)}`]
                            .filter(Boolean).join(", ")}. {isCompany && `You are the ${ROLE_LABELS[interview.role].toLowerCase()}.`}
                    </p>
                    {(question || (inCharge && interview.candidateEmail)) && (
                        <p className="iv-lead iv-email">{[question, inCharge && interview.candidateEmail && `Candidate: ${interview.candidateEmail}`].filter(Boolean).join(". ")}.</p>
                    )}
                </div>
                <div className="iv-row iv-actions">
                    {inCharge && interview.teamId && interview.candidateId && (
                        <Link href={candidatePath(interview.teamId, interview.candidateId)} className="iv-link">Candidate page</Link>
                    )}
                    {!interview.roomClosed && <Link href={interviewRoomPath(roomId)} className="qd-btn">Open the room</Link>}
                    {canPlan && !interview.cancelledAt && <button type="button" className="qd-btn qd-btn-quiet" onClick={() => setOpen("edit")}>Edit</button>}
                    {canPlan && !interview.cancelledAt && <button type="button" className="qd-btn qd-btn-quiet" onClick={() => setOpen("cancel")}>Cancel interview</button>}
                    {inCharge && isCompany && <Link href={`/interviews/${roomId}/console`} target="_blank" className="qd-btn qd-btn-quiet">Open my private window</Link>}
                    {inCharge && interview.teamId && <Link href={planNextPath(interview.teamId, interview)} className="qd-btn qd-btn-quiet">Plan it for another candidate</Link>}
                    {inCharge && !interview.teamId && hasQuestion(interview) && <Again roomId={roomId} isCompany={isCompany} />}
                    {inCharge && interview.startedAt && <button type="button" className="qd-btn qd-btn-quiet" onClick={() => window.print()}>Print or save as PDF</button>}
                </div>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} />}
            {inCharge && isCompany && (interview.cancelledAt || (canPlan && open === "cancel")) && (
                <CancelInterview
                    interview={interview}
                    onDone={(cancelledAt) => {
                        setOpen(null);
                        setData((d) => d && { ...d, interview: { ...d.interview, cancelledAt } });
                        return reload();
                    }}
                    onKeep={() => setOpen(null)}
                />
            )}
            {interview.roomClosed && <p className="iv-confirm">This interview is finished and its room is closed. Anything your interviewer shares with you appears on this page.</p>}
            {!inCharge && interview.cancelledAt && <p className="iv-confirm">This interview was cancelled. Ask your interviewer if you have questions.</p>}
            {open === "edit" && <EditInterview interview={interview} onClose={() => setOpen(null)} onSaved={reload} />}
            {interview.candidateNotes && (
                <section aria-labelledby="iv-from-title">
                    <h2 id="iv-from-title">{inCharge ? "Notes for the candidate" : "From your interviewer"}</h2>
                    <p className="iv-text">{interview.candidateNotes}</p>
                </section>
            )}

            {!inCharge && <RoomRecordings roomId={roomId} always={false} />}
            {!inCharge && (
                <section aria-labelledby="iv-feedback-title">
                    <h2 id="iv-feedback-title">Feedback</h2>
                    {reviews.length === 0
                        ? <p className="iv-empty">Nothing has been shared with you yet.</p>
                        : reviews.map((review) => <ReviewCard key={review.id} review={review} />)}
                </section>
            )}

            {inCharge && isCompany && interview.startedAt && <p className="iv-hint iv-screen">The printed report includes private notes and scores. Do not send it to the candidate.</p>}
            {inCharge && (
                <div className="iv-columns">
                    <div>
                        {canPlan && !interview.cancelledAt && interview.canEmail && (
                            <section aria-labelledby="iv-invitation-title">
                                <h2 id="iv-invitation-title">Invitation</h2>
                                {interview.candidateEmail
                                    ? <SendInvitation interview={interview} onSent={reload} />
                                    : <p className="iv-lead">To send the invitation from here, press Edit and add the candidate&apos;s email.</p>}
                            </section>
                        )}
                        {isCompany && !interview.cancelledAt && <InviteManager roomId={roomId} interview={interview} />}
                        <RoomRecordings roomId={roomId} always={isCompany && !!interview.startedAt} />

                        <section aria-labelledby="iv-scores-title">
                            <h2 id="iv-scores-title">{isCompany ? "Scorecards" : "Scores and feedback"}</h2>
                            {scoreFirst && <p className="iv-lead">You see what the other interviewers wrote after you save your own scorecard. That keeps each opinion independent.</p>}
                            {reviews.length === 0 && (
                                <p className="iv-empty">
                                    {isCompany
                                        ? "No scorecards to show yet. Fill yours in from your private window."
                                        : "No score yet. Finish the practice in the room, then score yourself and read the model answer."}
                                </p>
                            )}
                            {reviews.map((review) => (
                                <ReviewCard
                                    key={review.id}
                                    review={review}
                                    isMine={review.authorId === userId}
                                    isPractice={!isCompany}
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
                                <p className="iv-lead">Never shown to the candidate. Edit yours from your private window.</p>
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
                        {isCompany && <section aria-labelledby="iv-ai-title" className="iv-screen">
                            <h2 id="iv-ai-title">AI</h2>
                            <AiSwitch
                                roomId={roomId}
                                interview={interview}
                                problem={hasQuestion(interview) ? problemTitle(interview) : interview.shownProblem ? "the one that you show in the room" : null}
                                place="page"
                                onChange={(change) => setData((d) => d && { ...d, interview: { ...d.interview, ...change } })}
                                onFailed={reload}
                            />
                        </section>}
                        {isCompany && <section aria-labelledby="iv-members-title">
                            <h2 id="iv-members-title">People</h2>
                            <People roomId={roomId} role={interview.role} members={members} onRemoved={reload} />
                        </section>}
                    </div>
                </div>
            )}
            {report && interview.startedAt && <WorkReport roomId={roomId} report={report} />}
        </>
    );
}

/** A new empty room with the same problem and rules, so every candidate gets the same interview. */
function Again({ roomId, isCompany }: { roomId: string; isCompany: boolean }) {
    const api = useInterviewsApi();
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const start = async () => {
        setBusy(true);
        setError(null);
        try {
            const { interview } = await api.again(roomId);
            router.push(isCompany ? `/interviews/${interview.roomId}` : interviewRoomPath(interview.roomId));
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <>
            <button type="button" className="qd-btn qd-btn-quiet" disabled={busy} onClick={start}>
                {busy ? "Creating…" : isCompany ? "Use again for another candidate" : "Try again"}
            </button>
            {error !== null && <ErrorNote error={error} />}
        </>
    );
}
