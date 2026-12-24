"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DSA_TOPICS, topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { NO_FILTER, STATUS_TEXT, dsaRoomPath, filterProblems, statusOf, type DsaFilter } from "@/lib/dsa-progress";
import { ErrorNote } from "./interview/ErrorNote";

/** Every DSA problem, with what this person solved. */
export function DsaProblems() {
    const api = useInterviewsApi();
    const { data, error, reload } = useLoad(api.dsaProgress);
    // Back from the room, or another window solved one
    useRefresh(reload, null);
    const { createRoom, isCreating, error: createError } = useCreateRoom();
    const [opening, setOpening] = useState<string | null>(null);
    const [filter, setFilter] = useState(NO_FILTER);

    const progress = useMemo(() => new Map(data?.progress.map((p) => [p.problemId, p])), [data]);
    const status = (id: string) => statusOf(progress.get(id));
    const solved = DSA_PROBLEMS.filter((p) => status(p.id) === "solved").length;
    const found = filterProblems(DSA_PROBLEMS, filter, status);
    const isFiltered = Object.values(filter).some(Boolean);

    const choice = (name: "topic" | "difficulty" | "status", label: string, all: string, options: [string, string][]) => (
        <select className="iv-input" aria-label={label} value={filter[name]} onChange={(e) => setFilter({ ...filter, [name]: e.target.value } as DsaFilter)}>
            <option value="">{all}</option>
            {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
    );
    const same = (values: string[]) => values.map((v): [string, string] => [v, v]);

    return (
        <>
            <div className="iv-title">
                <div>
                    <h1>DSA problems</h1>
                    <p className="iv-lead">Each problem opens on a board of its own, and brings you back to the same board next time.</p>
                </div>
                <div className="iv-solved">
                    <p role="status">{data ? <><strong>{solved}</strong> of {DSA_PROBLEMS.length} solved</> : error === null ? "Loading what you solved…" : ""}</p>
                    {data && <progress aria-hidden="true" value={solved} max={DSA_PROBLEMS.length} />}
                </div>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/problems" />}
            {createError && <p role="alert" className="iv-alert">{createError}</p>}
            <section aria-label="Problems">
                <div className="iv-filters">
                    <input type="search" className="iv-input" aria-label="Search problems" placeholder="Search by name" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
                    {choice("topic", "Topic", "Every topic", same(Object.keys(DSA_TOPICS)))}
                    {choice("difficulty", "Difficulty", "Any difficulty", same(["Easy", "Medium", "Hard"]))}
                    {choice("status", "Progress", "Solved or not", Object.entries(STATUS_TEXT))}
                </div>
                <p className="iv-row iv-hint">
                    <span role="status">{found.length} {found.length === 1 ? "problem" : "problems"}</span>
                    {isFiltered && <button type="button" className="iv-link" onClick={() => setFilter(NO_FILTER)}>Show all</button>}
                </p>
                <ul className="iv-list iv-problems">
                    {found.map(({ id, title, difficulty }) => {
                        const roomId = progress.get(id)?.roomId;
                        const state = status(id);
                        return (
                            <li key={id}>
                                <div><strong>{title}</strong><small>{difficulty}, {topicOf(id)}</small></div>
                                {state !== "new" && <span className={`iv-mark is-${state}`}>{state === "solved" && "✓ "}{STATUS_TEXT[state]}</span>}
                                {roomId
                                    ? <Link href={dsaRoomPath(roomId, id)} aria-label={`Continue ${title}`} className="qd-btn qd-btn-small qd-btn-quiet">Continue</Link>
                                    : (
                                        // Not before we know whether there is a board already
                                        <button type="button" aria-label={`Start ${title}`} className="qd-btn qd-btn-small qd-btn-quiet" disabled={!data || isCreating}
                                            onClick={() => { setOpening(id); void createRoom({ prefix: "dsa", problemId: id, title }); }}>
                                            {isCreating && opening === id ? "Opening…" : "Start"}
                                        </button>
                                    )}
                            </li>
                        );
                    })}
                </ul>
            </section>
        </>
    );
}
