"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import type { AiReview, HumanReview, Review } from "@/lib/interviews-api";
import { RUBRIC, levelName } from "@/lib/rubric";
import { ErrorNote } from "./ErrorNote";

/** One scorecard. Summaries are untrusted, so they are only ever shown as text. */
export function ReviewCard({ review, isMine = false, isPractice = false, sharing }: {
    review: Review;
    isMine?: boolean;
    /** Someone scored their own practice. */
    isPractice?: boolean;
    sharing?: { roomId: string; allowed: boolean; onDone: () => Promise<unknown> };
}) {
    const isAi = review.author === "AI";
    return (
        <article className="iv-entry">
            <h3>{isAi ? "AI feedback" : isPractice ? "Your own score" : `${review.authorName ?? "Interviewer"}${isMine ? " (you)" : ""}`}</h3>
            <small>{formatDate(review.createdAt)}</small>
            {isAi && <p className="iv-hint">Written by AI. It can be wrong, so check it against the board and code. Quotes are from the candidate's work.</p>}
            <Scores review={review} />
            <p className="iv-text">{review.summary}</p>
            {sharing && <Sharing reviewId={review.id} shared={review.shared === true} {...sharing} />}
        </article>
    );
}

export function Scores({ review }: { review: Pick<HumanReview, "author" | "scores"> | Pick<AiReview, "author" | "scores"> }) {
    return (
        <dl className="iv-scores">
            {review.author === "AI"
                ? RUBRIC.map(({ key, label }) => {
                    const rating = review.scores[key];
                    // Missing means the AI may not score it. null means there was nothing to read.
                    if (rating === undefined) return null;
                    return (
                        <div key={key}>
                            <dt>{label}</dt>
                            <dd>{rating ? <Score value={rating.score} /> : "No code to assess"}</dd>
                            {rating && (
                                <dd className="iv-evidence">
                                    <blockquote>{rating.citation}</blockquote>
                                    <p>{rating.comment}</p>
                                </dd>
                            )}
                        </div>
                    );
                })
                : RUBRIC.map(({ key, label }) => {
                    const score = review.scores[key];
                    return score && <div key={key}><dt>{label}</dt><dd><Score value={score} /></dd></div>;
                })}
        </dl>
    );
}

function Score({ value }: { value: number }) {
    return (
        <>
            <span className="iv-pips" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => <i key={n} className={n <= value ? "is-on" : ""} />)}
            </span>
            {value} of 4, {levelName(value)}
        </>
    );
}

function Sharing({ roomId, reviewId, shared, allowed, onDone }: {
    roomId: string;
    reviewId: number;
    shared: boolean;
    allowed: boolean;
    onDone: () => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const change = async () => {
        setBusy(true);
        setError(null);
        try {
            await api.shareReview(roomId, reviewId, !shared);
        } catch (e) {
            setError(e);
        }
        // Also after an error: a request that timed out may still have worked.
        await onDone();
        setBusy(false);
    };

    return (
        <div className="iv-sharing">
            <p role="status">{shared ? "Shared: the candidate can read these scores and this summary." : "Not shared with the candidate."}</p>
            {allowed
                ? (
                    <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" disabled={busy} onClick={change}>
                        {busy ? "Saving…" : shared ? "Stop sharing" : "Share with candidate"}
                    </button>
                )
                : <p className="iv-hint">Only its author or the owner can change this.</p>}
            {error !== null && <ErrorNote error={error} />}
        </div>
    );
}
