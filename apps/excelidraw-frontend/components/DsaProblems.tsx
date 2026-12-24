"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DSA_TOPICS, topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { NO_FILTER, STATUS_TEXT, filterProblems, practicePath, statusOf, type DsaFilter } from "@/lib/dsa-progress";
import { ErrorNote } from "./interview/ErrorNote";

/** Every DSA problem, with what this person solved. */
export function DsaProblems() {
    const api = useInterviewsApi();
    const { data, error, reload } = useLoad(api.dsaProgress);
    // Another window solved one
    useRefresh(reload, null);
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
                    <p className="iv-lead">Solve them one by one, in Java, Python, C++ or TypeScript. Your code is kept, so you can go on another day.</p>
                </div>
                <div className="iv-solved">
                    <p role="status">{data ? <><strong>{solved}</strong> of {DSA_PROBLEMS.length} solved</> : error === null ? "Loading what you solved…" : ""}</p>
                    {data && <progress aria-hidden="true" value={solved} max={DSA_PROBLEMS.length} />}
                </div>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/problems" />}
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
                        const state = status(id);
                        const action = progress.get(id)?.roomId ? "Continue" : "Start";
                        return (
                            <li key={id}>
                                <div><strong>{title}</strong><small>{difficulty}, {topicOf(id)}</small></div>
                                {state !== "new" && <span className={`iv-mark is-${state}`}>{state === "solved" && "✓ "}{STATUS_TEXT[state]}</span>}
                                <Link href={practicePath(id)} aria-label={`${action} ${title}`} className="qd-btn qd-btn-small qd-btn-quiet">{action}</Link>
                            </li>
                        );
                    })}
                </ul>
            </section>
        </>
    );
}
