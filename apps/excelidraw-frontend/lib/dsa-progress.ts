import type { DsaProgress } from "@repo/common/dsa";
import { topicOf } from "@/config/dsa/topics";

export type DsaStatus = "solved" | "tried" | "new";
export const STATUS_TEXT: Record<DsaStatus, string> = { solved: "Solved", tried: "Tried", new: "Not started" };

/** A problem that was only opened counts as not started. */
export const statusOf = (progress: DsaProgress | undefined): DsaStatus => (progress?.solvedAt ? "solved" : progress?.triedAt ? "tried" : "new");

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

export const dsaRoomPath = (roomId: number, problemId: string) => `/canvas/${roomId}?screen=dsa&problemId=${encodeURIComponent(problemId)}`;
