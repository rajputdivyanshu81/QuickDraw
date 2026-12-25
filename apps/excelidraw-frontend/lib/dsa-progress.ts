import type { DsaProgress } from "@repo/common/dsa";
import { DSA_TOPICS, topicOf, type DsaTopic } from "@/config/dsa/topics";

export type DsaStatus = "solved" | "tried" | "new";
export const STATUS_TEXT: Record<DsaStatus, string> = { solved: "Solved", tried: "Tried", new: "Not started" };

/** A problem that was only opened counts as not started. */
export const statusOf = (progress: DsaProgress | undefined): DsaStatus => (progress?.solvedAt ? "solved" : progress?.triedAt ? "tried" : "new");

/** How many problems of each topic are solved. */
export const topicCounts = (status: (id: string) => DsaStatus) => Object.entries(DSA_TOPICS).map(([topic, ids]) => ({
    topic: topic as DsaTopic, solved: ids.filter((id) => status(id) === "solved").length, total: ids.length,
}));

/** The date on the clock of this computer, as 2026-12-25. */
export const localDay = (date: Date) =>
    [String(date.getFullYear()).padStart(4, "0"), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/** Days are counted as dates, because a day is not always 24 hours long. */
const dayBefore = (day: string) => new Date(Date.parse(day) - 24 * 60 * 60_000).toISOString().slice(0, 10);

export interface Streak {
    /** Days in a row until today, or until yesterday while today is still open. */
    current: number;
    longest: number;
    /** Did they already practise today? */
    today: boolean;
}

export function streakOf(days: readonly string[], today: string): Streak {
    const all = new Set(days);
    const until = (day: string) => {
        let length = 0;
        for (let d = day; all.has(d); d = dayBefore(d)) length++;
        return length;
    };
    // A later date can be there after a flight to the west
    const last = days.find((day) => day > today) ?? (all.has(today) ? today : dayBefore(today));
    const longest = Math.max(0, ...days.filter((day) => !all.has(new Date(Date.parse(day) + 24 * 60 * 60_000).toISOString().slice(0, 10))).map(until));
    return { current: until(last), longest, today: last >= today };
}

export interface PracticeYear {
    /** Columns from Sunday to Saturday. null is a day outside the year. */
    weeks: ({ day: string; practised: boolean } | null)[][];
    /** The column where each month begins. */
    months: { week: number; day: string }[];
    /** How many of these days have practice. */
    count: number;
}

/** The last 12 months until today, as weeks. */
export function practiceYear(days: readonly string[], today: string): PracticeYear {
    const all = new Set(days);
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    // In UTC every day has 24 hours, and these are only dates
    const weeks: PracticeYear["weeks"] = [], months: PracticeYear["months"] = [];
    let count = 0;
    for (let time = Date.UTC(y - 1, m - 1, d + 1); time <= Date.UTC(y, m - 1, d); time += 24 * 60 * 60_000) {
        const date = new Date(time), day = date.toISOString().slice(0, 10), weekday = date.getUTCDay();
        if (!weeks.length || weekday === 0) weeks.push(Array.from({ length: weekday }, () => null));
        weeks.at(-1)!.push({ day, practised: all.has(day) });
        if (all.has(day)) count++;
        if (date.getUTCDate() === 1) months.push({ week: weeks.length - 1, day });
    }
    // The month that has already begun gets its name too, if there is room before the next one
    if (months[0]!.week > 2) months.unshift({ week: 0, day: weeks[0]!.find(Boolean)!.day });
    return { weeks, months, count };
}

export interface DsaFilter {
    search: string;
    /** "" for all of them, also below. */
    topic: string;
    difficulty: string;
    status: DsaStatus | "";
}
export const NO_FILTER: DsaFilter = { search: "", topic: "", difficulty: "", status: "" };

export function filterProblems<T extends { id: string; title: string; difficulty: string }>(problems: readonly T[], filter: DsaFilter, status: (id: string) => DsaStatus): T[] {
    const words = filter.search.toLowerCase().split(/\s+/).filter(Boolean);
    return problems.filter((p) => words.every((word) => p.title.toLowerCase().includes(word))
        && (!filter.topic || topicOf(p.id) === filter.topic)
        && (!filter.difficulty || p.difficulty === filter.difficulty)
        && (!filter.status || status(p.id) === filter.status));
}

export const practicePath = (problemId: string) => `/problems/${encodeURIComponent(problemId)}`;
