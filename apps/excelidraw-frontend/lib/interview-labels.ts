import { PRACTICE_TRACKS } from "@/config/practice-tracks";
import type { Interview, Role } from "./interviews-api";

export const ROLE_LABELS: Record<Role, string> = {
    OWNER: "Owner",
    INTERVIEWER: "Interviewer",
    CANDIDATE: "Candidate",
    GUEST: "Guest",
};

export function problemTitle({ track, problemId, question }: Pick<Interview, "track" | "problemId" | "question">): string {
    if (question) return question.title;
    const problems = PRACTICE_TRACKS.find((t) => t.label === track)?.problems;
    return problems?.find((p) => p.id === problemId)?.title ?? problemId ?? "Interview";
}

export const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export const interviewRoomPath = (roomId: number | string) => `/canvas/${roomId}?interview=1`;
