"use client";

import { useState } from "react";
import Link from "next/link";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, problemTitle } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

const GROUPS = [
    { mode: "company", title: "Interviews" },
    { mode: "solo", title: "Practice" },
] as const;

function Item({ interview }: { interview: Interview }) {
    const isPractice = interview.mode === "solo";
    const state = interview.endedAt ? "Finished" : interview.startedAt ? "In progress" : "Not started";
    return (
        <li>
            <Link href={`/interviews/${interview.roomId}`}>
                <strong>{problemTitle(interview)}</strong>
                <small>{[interview.track, state, formatDate(interview.createdAt)].filter(Boolean).join(", ")}</small>
            </Link>
            <span className="iv-tag">
                {!isPractice ? ROLE_LABELS[interview.role] : interview.ownScore != null ? `${interview.ownScore.toFixed(1)} of 4` : "No score yet"}
            </span>
        </li>
    );
}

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
            <h2 id="iv-list-title">Yours so far</h2>
            {!data && !error && <p role="status" className="iv-empty">Loading your interviews…</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/interviews" />}
            {data?.interviews.length === 0 && (
                <p className="iv-empty">Nothing here yet. Start a practice or create an interview.</p>
            )}
            {data && GROUPS.map(({ mode, title }) => {
                const group = data.interviews.filter((interview) => interview.mode === mode);
                return group.length > 0 && (
                    <div key={mode}>
                        <h3 className="iv-group">{title}</h3>
                        <ul className="iv-list">{group.map((interview) => <Item key={interview.roomId} interview={interview} />)}</ul>
                    </div>
                );
            })}
            {moreError !== null && <ErrorNote error={moreError} returnTo="/interviews" />}
            {data?.nextBefore && (
                <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" disabled={loadingMore} onClick={() => loadMore(data.nextBefore!)}>
                    {loadingMore ? "Loading…" : "Show older"}
                </button>
            )}
        </section>
    );
}
