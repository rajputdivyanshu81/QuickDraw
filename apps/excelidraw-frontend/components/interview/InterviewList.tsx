"use client";

import { useState } from "react";
import Link from "next/link";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, problemTitle } from "@/lib/interview-labels";
import { ErrorNote } from "./ErrorNote";

export function InterviewList() {
    const api = useInterviewsApi();
    const { data, setData, error, reload } = useLoad(api.list);
    const [loadingMore, setLoadingMore] = useState(false);
    const [moreError, setMoreError] = useState<unknown>(null);

    const loadMore = async (before: number) => {
        setLoadingMore(true);
        setMoreError(null);
        try {
            const next = await api.list(before);
            setData((current) => ({
                interviews: [...(current?.interviews ?? []), ...next.interviews],
                nextBefore: next.nextBefore,
            }));
        } catch (e) {
            setMoreError(e);
        } finally {
            setLoadingMore(false);
        }
    };

    return (
        <section aria-labelledby="iv-list-title">
            <h2 id="iv-list-title">Your interviews</h2>
            {!data && !error && <p role="status" className="iv-empty">Loading your interviews…</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/interviews" />}
            {data?.interviews.length === 0 && (
                <p className="iv-empty">No interviews yet. Create one, then invite your candidate with a link.</p>
            )}
            {data && data.interviews.length > 0 && (
                <ul className="iv-list">
                    {data.interviews.map((interview) => (
                        <li key={interview.roomId}>
                            <Link href={`/interviews/${interview.roomId}`}>
                                <strong>{problemTitle(interview)}</strong>
                                <small>
                                    {[
                                        interview.track,
                                        interview.mode === "company" ? "Company interview" : "Solo practice",
                                        interview.endedAt ? "Ended" : null,
                                        formatDate(interview.createdAt),
                                    ].filter(Boolean).join(", ")}
                                </small>
                            </Link>
                            <span className="iv-tag">{ROLE_LABELS[interview.role]}</span>
                        </li>
                    ))}
                </ul>
            )}
            {moreError !== null && <ErrorNote error={moreError} returnTo="/interviews" />}
            {data?.nextBefore && (
                <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" disabled={loadingMore} onClick={() => loadMore(data.nextBefore!)}>
                    {loadingMore ? "Loading…" : "Show older"}
                </button>
            )}
        </section>
    );
}
