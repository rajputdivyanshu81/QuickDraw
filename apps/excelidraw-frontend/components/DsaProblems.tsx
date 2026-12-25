"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DSA_TOPICS, topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { useInterviewsApi, useLoad, useNow, useRefresh } from "@/hooks/useInterviews";
import { NO_FILTER, STATUS_TEXT, filterProblems, localDay, practicePath, practiceYear, statusOf, streakOf, topicCounts, type DsaFilter } from "@/lib/dsa-progress";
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
    const filters = useRef<HTMLDivElement>(null);
    const chooseTopic = (topic: string) => {
        setFilter({ ...filter, topic: filter.topic === topic ? "" : topic });
        // Otherwise nothing seems to happen where the list is below the screen
        const box = filters.current;
        if (box && box.getBoundingClientRect().bottom > window.innerHeight * 0.7) box.scrollIntoView({ block: "start" });
    };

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
                    {data && <StreakLine days={data.days} />}
                </div>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo="/problems" />}
            {data && <PracticeGraph days={data.days} />}
            {data && <Topics counts={topicCounts(status)} chosen={filter.topic} onChoose={chooseTopic} />}
            <section aria-label="Problems">
                <div ref={filters} className="iv-filters">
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

const inDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function StreakLine({ days }: { days: string[] }) {
    // The server does not know which day it is here
    const now = useNow();
    if (now === null) return null;
    const { current, longest, today } = streakOf(days, localDay(new Date(now)));
    return (
        <div className="iv-streak">
            <p>{current > 0 ? <><strong>{inDays(current)}</strong> in a row</> : "No streak at the moment"}{longest > current && `, longest ${inDays(longest)}`}</p>
            <small>{current > 0 && !today ? "You can still add today, until midnight." : "A day counts when you press Submit, right or wrong."}</small>
        </div>
    );
}

const dateText = (day: string, format: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString(undefined, { ...format, timeZone: "UTC" });
const fullDate = (day: string) => dateText(day, { day: "numeric", month: "short", year: "numeric" });

/** One square for each day of the last 12 months. We know whether somebody practised, not how much. */
function PracticeGraph({ days }: { days: string[] }) {
    const now = useNow();
    const today = now === null ? null : localDay(new Date(now));
    const year = useMemo(() => today && practiceYear(days, today), [days, today]);
    if (!year) return null;
    const { weeks, months, count } = year;
    return (
        <section aria-labelledby="practice-days" className="iv-year">
            <h2 id="practice-days">Practice days</h2>
            <p>{count ? `You practised on ${inDays(count)} in the last 12 months.` : "Press Submit on a problem, and today is filled in."}</p>
            {/* The sentence above says it for screen readers. The keyboard can scroll it. */}
            <div className="iv-year-scroll" role="img" aria-label="A square for each day of the last 12 months" tabIndex={0}>
                <div className="iv-year-grid" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(10px, 1fr))` }}>
                    {months.map(({ week, day }) => <span key={day} style={{ gridColumn: week + 1 }}>{dateText(day, { month: "short" })}</span>)}
                    {weeks.map((week, column) => week.map((d, row) => d && (
                        <i key={d.day} title={`${fullDate(d.day)}${d.day === today ? ", today" : ""}: ${d.practised ? "practised" : "no practice"}`}
                            className={`${d.practised ? "is-done" : ""} ${d.day === today ? "is-today" : ""}`} style={{ gridColumn: column + 1, gridRow: row + 2 }} />
                    )))}
                </div>
            </div>
        </section>
    );
}

/** What is solved in each topic. A click shows only that topic below. */
function Topics({ counts, chosen, onChoose }: { counts: ReturnType<typeof topicCounts>; chosen: string; onChoose: (topic: string) => void }) {
    const [open, setOpen] = useState(true);
    // On a phone it would push the list out of sight
    useEffect(() => { if (window.matchMedia?.("(max-width: 760px)").matches) setOpen(false); }, []);
    return (
        <details className="iv-topics" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
            <summary>Your progress by topic</summary>
            <ul>
                {counts.map(({ topic, solved, total }) => (
                    <li key={topic}>
                        <button type="button" aria-pressed={chosen === topic} onClick={() => onChoose(topic)}>
                            <span>{topic}</span>
                            <span>{solved} of {total}<span className="iv-sr"> solved</span></span>
                            <progress aria-hidden="true" value={solved} max={total} />
                        </button>
                    </li>
                ))}
            </ul>
        </details>
    );
}
