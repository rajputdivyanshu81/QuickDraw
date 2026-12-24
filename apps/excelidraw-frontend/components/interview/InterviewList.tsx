"use client";

import { useState } from "react";
import Link from "next/link";
import { useInterviewsApi, type useLoad } from "@/hooks/useInterviews";
import { ROLE_LABELS, formatDate, interviewTitle } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import { addPage, type Page } from "@/lib/schedule";
import { ErrorNote } from "./ErrorNote";

const GROUPS = [
    { mode: "company", title: "Interviews" },
    { mode: "solo", title: "Practice" },
] as const;

function Item({ interview }: { interview: Interview }) {
    const isPractice = interview.mode === "solo";
    const state = interview.endedAt ? "Finished" : interview.cancelledAt ? "Cancelled" : interview.startedAt ? "In progress" : "Not started";
    return (
        <li>
            <Link href={`/interviews/${interview.roomId}`}>
                <strong>{interviewTitle(interview)}</strong>
                <small>{[interview.track, state, formatDate(interview.startsAt ?? interview.createdAt)].filter(Boolean).join(", ")}</small>
            </Link>
            <span className="iv-tag">
                {!isPractice ? ROLE_LABELS[interview.role] : interview.ownScore != null ? `${interview.ownScore.toFixed(1)} of 4` : "No score yet"}
            </span>
        </li>
    );
}

/** What someone did before, page by page. `list` is loaded by the page, which may use it for more. */
export function EarlierList({ title, list: { data, setData, error, reload }, only, hidden, empty }: {
    title: string;
    list: ReturnType<typeof useLoad<Page<Interview>>>;
    only?: Interview["mode"];
    /** Already on the page somewhere else */
    hidden?: Interview[];
    empty: string;
}) {
    const api = useInterviewsApi();
    const [loadingMore, setLoadingMore] = useState(false);
    const [moreError, setMoreError] = useState<unknown>(null);
    const shown = data?.interviews.filter((i) => (!only || i.mode === only) && !hidden?.some((h) => h.roomId === i.roomId));

    const loadMore = async (before: number) => {
        setLoadingMore(true);
        setMoreError(null);
        try {
            const next = await api.list(before);
            setData((current) => addPage(current, next));
        } catch (e) {
            setMoreError(e);
        } finally {
            setLoadingMore(false);
        }
    };

    return (
        <section aria-labelledby="iv-list-title" className="iv-section">
            <h2 id="iv-list-title">{title}</h2>
            {!data && error === null && <p role="status" className="iv-empty">Loading…</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/interviews" />}
            {data && shown?.length === 0 && !data.nextBefore && <p className="iv-empty">{empty}</p>}
            {shown && GROUPS.map(({ mode, title: name }) => {
                const group = shown.filter((interview) => interview.mode === mode);
                return group.length > 0 && (
                    <div key={mode}>
                        {!only && <h3 className="iv-group">{name}</h3>}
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
