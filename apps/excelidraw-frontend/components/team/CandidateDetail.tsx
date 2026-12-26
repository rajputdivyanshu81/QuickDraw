"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CANDIDATE_STATUSES, type CandidatePage, type CandidateRound, type CandidateStatus, type RoundReview } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { Scores } from "@/components/interview/ReviewCard";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import type { AiReview, CandidateDetails, HumanReview } from "@/lib/interviews-api";
import { STATUS_LABELS, candidatePath, candidatesPath, planPath } from "@/lib/teams";
import { CandidateForm } from "./CandidateForm";
import { Status } from "./Candidates";

const detailsOf = ({ candidate: { name, email, position, notes } }: CandidatePage): CandidateDetails =>
    ({ name, email: email ?? "", position: position ?? "", notes });

export function CandidateDetail({ teamId, id }: { teamId: number; id: number }) {
    const api = useInterviewsApi();
    const { data, setData, error, reload } = useLoad(useCallback(() => api.candidate(teamId, id), [api, teamId, id]));
    useRefresh(reload, null);
    /** What the form began with, to notice when someone else saves meanwhile */
    const [editing, setEditing] = useState<CandidateDetails | null>(null);

    const back = <Link href={candidatesPath(teamId)} className="iv-back">All candidates</Link>;
    if (!data) {
        return (
            <>
                {back}
                {error !== null
                    ? <><h1>Candidate</h1><ErrorNote error={error} onRetry={reload} returnTo={candidatePath(teamId, id)} /></>
                    : <p role="status" className="iv-empty">Loading the candidate…</p>}
            </>
        );
    }
    const { candidate, rounds, isAdmin } = data;

    const save = async (details: CandidateDetails) => {
        const now = detailsOf(await api.candidate(teamId, id));
        if (JSON.stringify(now) !== JSON.stringify(editing)) {
            setEditing(now);
            await reload();
            return "Someone else changed this page while you were writing. Their version is below this form. Save again to replace it with yours.";
        }
        setData(await api.saveCandidate(teamId, id, details));
        setEditing(null);
    };

    return (
        <>
            {back}
            <div className="iv-title">
                <div>
                    <h1>{candidate.name}</h1>
                    <p className="iv-lead iv-email">{[candidate.position, candidate.email ?? "no email address"].filter(Boolean).join(", ")}</p>
                    <p className="tm-decision">
                        <Status status={candidate.status} />
                        {candidate.decidedAt && <span className="iv-hint">{candidate.decidedByName ? `Set by ${candidate.decidedByName}` : "Set"} on {formatDate(candidate.decidedAt)}</span>}
                    </p>
                </div>
                <div className="iv-row iv-actions">
                    {!editing && <button type="button" className="iv-link" onClick={() => setEditing(detailsOf(data))}>Edit</button>}
                    <Link href={planPath(teamId, id)} className="qd-btn">Plan a round</Link>
                </div>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={candidatePath(teamId, id)} />}
            {editing && <CandidateForm start={detailsOf(data)} saveName="Save changes" returnTo={candidatePath(teamId, id)} onSave={save} onClose={() => setEditing(null)} />}

            <div className="iv-columns iv-section">
                <section aria-labelledby="cd-rounds">
                    <h2 id="cd-rounds">Rounds</h2>
                    {rounds.length === 0 && <p className="iv-empty">No rounds yet.</p>}
                    {rounds.map((round, i) => <Round key={round.roomId ?? `at-${round.createdAt}-${i}`} round={round} number={i + 1} />)}
                </section>
                <div>
                    <section aria-labelledby="cd-notes-title">
                        <h2 id="cd-notes-title">Notes</h2>
                        {candidate.notes ? <p className="iv-text">{candidate.notes}</p> : <p className="iv-empty">No notes yet.</p>}
                        <p className="iv-hint">Only your team can read these.</p>
                    </section>
                    {isAdmin && <Decision key={`${candidate.status}-${candidate.decidedAt}`} teamId={teamId} candidate={candidate} onDecided={setData} />}
                    {isAdmin && <Delete teamId={teamId} id={id} name={candidate.name} />}
                </div>
            </div>
        </>
    );
}

function when({ cancelledAt, endedAt, startedAt, startsAt }: CandidateRound): string {
    if (cancelledAt) return "Cancelled";
    if (endedAt) return `Finished ${formatDate(endedAt)}`;
    if (startedAt) return `Started ${formatDate(startedAt)}`;
    return startsAt ? `Planned for ${formatDate(startsAt)}` : "Planned, without a time";
}

function Round({ round, number }: { round: CandidateRound; number: number }) {
    const { title, roomId, interviewers, results, reviews } = round;
    const name = title ?? `Round ${number}`;
    return (
        <article className="iv-entry">
            <h3>{roomId === null ? name : <Link href={`/interviews/${roomId}`}>{name}</Link>}</h3>
            <small>{when(round)}. {interviewers.length === 1 ? "Interviewer" : "Interviewers"}: {interviewers.join(", ")}.</small>
            {results === "none" && <p className="iv-hint">Only the interviewers of this round and the admins of the team see its scores.</p>}
            {results === "score-first" && <p className="iv-hint iv-note">Give your own score first. Then you see what the others gave.</p>}
            {results === "all" && reviews.length === 0 && !round.cancelledAt && <p className="iv-hint">No scores yet.</p>}
            {reviews.map((review, i) => <Review key={i} review={review} />)}
        </article>
    );
}

/** One line for each score, because there can be many rounds. */
function Review({ review: { isAi, authorName, scores, average, summary } }: { review: RoundReview }) {
    // The server sends only what fits the rubric
    const known = isAi ? { author: "AI" as const, scores: scores as AiReview["scores"] } : { author: "HUMAN" as const, scores: scores as HumanReview["scores"] };
    return (
        <details className="tm-review">
            <summary>
                <span>{isAi ? "AI feedback" : authorName ?? "Interviewer"}</span>
                {average !== null && <b>{average.toFixed(1)} of 4</b>}
            </summary>
            {isAi && <p className="iv-hint">Written by AI. It can be wrong, so check it against the board and code.</p>}
            <Scores review={known} />
            <p className="iv-text">{summary}</p>
        </details>
    );
}

function Decision({ teamId, candidate, onDecided }: { teamId: number; candidate: CandidatePage["candidate"]; onDecided: (page: CandidatePage) => void }) {
    const api = useInterviewsApi();
    const [status, setStatus] = useState<CandidateStatus>(candidate.status);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const save = async () => {
        setBusy(true);
        setError(null);
        try {
            onDecided(await api.decide(teamId, candidate.id, status));
        } catch (e) {
            setError(e);
        }
        setBusy(false);
    };

    return (
        <section aria-labelledby="cd-decision">
            <h2 id="cd-decision">Decision</h2>
            <fieldset className="iv-plain iv-choice tm-choice">
                <legend className="iv-sr">Status of {candidate.name}</legend>
                {CANDIDATE_STATUSES.map((s) => (
                    <label key={s}><input type="radio" name="cd-decision" checked={status === s} onChange={() => setStatus(s)} /><b>{STATUS_LABELS[s]}</b></label>
                ))}
            </fieldset>
            <p className="iv-hint">The team sees this with your name. We do not tell the candidate.</p>
            {error !== null && <ErrorNote error={error} returnTo={candidatePath(teamId, candidate.id)} />}
            <div className="iv-row iv-send"><button type="button" className="qd-btn" disabled={busy || status === candidate.status} onClick={save}>{busy ? "Saving…" : "Save decision"}</button></div>
        </section>
    );
}

function Delete({ teamId, id, name }: { teamId: number; id: number; name: string }) {
    const api = useInterviewsApi();
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const remove = async () => {
        setBusy(true);
        setError(null);
        try {
            await api.deleteCandidate(teamId, id);
            router.replace(candidatesPath(teamId));
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <section aria-label="Delete this candidate">
            {!open && <button type="button" className="iv-link" onClick={() => setOpen(true)}>Delete this candidate</button>}
            {open && (
                <div className="iv-confirm">
                    <p>Delete {name}, with the notes and the decision? You cannot undo this. The interviews stay with the people who were in them.</p>
                    <div className="iv-row">
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={() => setOpen(false)}>Keep</button>
                    </div>
                </div>
            )}
            {error !== null && <ErrorNote error={error} returnTo={candidatePath(teamId, id)} />}
        </section>
    );
}
