import type { RoundMinutes } from "@repo/common/interview";
import { INTERVIEW_STAGES, type InterviewStage, type InterviewState } from "@repo/common/types";

export interface StageInfo {
    id: InterviewStage;
    label: string;
    /** 0 means no countdown. */
    minutes: number;
    goal: string;
}

type Track = "HLD" | "LLD";

const LLD: Record<InterviewStage, Omit<StageInfo, "id" | "minutes">> = {
    CLARIFY: { label: "Clarify", goal: "Ask about scope and state what you assume." },
    ENTITIES: { label: "Classes", goal: "List the main classes and what each one is responsible for." },
    DIAGRAM: { label: "Diagram", goal: "Draw the classes and connect them." },
    CODE: { label: "Code", goal: "Write the core classes and methods." },
    EXTEND: { label: "Extend", goal: "Handle a new requirement." },
    DONE: { label: "Finished", goal: "The interview is over." },
};
const HLD: typeof LLD = {
    ...LLD,
    ENTITIES: { label: "Outline", goal: "List the main services, data and APIs." },
    DIAGRAM: { label: "Architecture", goal: "Draw how requests and data flow." },
    CODE: { label: "Deep dive", goal: "Go into detail on the hardest parts." },
};

/** Minutes for each stage except the last. Long rounds are mostly for writing code. */
const MINUTES: Record<RoundMinutes, readonly number[]> = {
    45: [5, 7, 11, 15, 7],
    60: [5, 10, 15, 20, 10],
    90: [5, 10, 20, 40, 15],
    0: [],
};

export function stagesFor(track: Track | null, round: RoundMinutes = 60): StageInfo[] {
    const info = track === "HLD" ? HLD : LLD;
    return INTERVIEW_STAGES.map((id, i) => ({ id, ...info[id], minutes: MINUTES[round]?.[i] ?? 0 }));
}

/** How far this computer's clock is behind the server's, in milliseconds. */
export const clockOffset = (state: InterviewState, receivedAt: number) => Date.parse(state.serverNow) - receivedAt;

/** Whole seconds left, 0 once time is up, or null when there is no countdown. */
export function secondsLeft(stageEndsAt: string | null, offset: number, now: number): number | null {
    if (!stageEndsAt) return null;
    return Math.max(0, Math.ceil((Date.parse(stageEndsAt) - (now + offset)) / 1000));
}

/** Whole seconds left, also while the timer is paused. */
export function timeLeft(state: Pick<InterviewState, "stageEndsAt" | "pausedSeconds"> & { offset: number }, now: number): number | null {
    return state.pausedSeconds === null ? secondsLeft(state.stageEndsAt, state.offset, now) : Math.max(0, state.pausedSeconds);
}

/** Like withStage, for pausing and carrying on. */
export function withPause<T extends InterviewState & { offset: number }>(state: T, paused: boolean, now: number): T {
    const serverNow = now + state.offset;
    if (paused) {
        if (!state.stageEndsAt) return state;
        return { ...state, stageEndsAt: null, pausedSeconds: Math.round((Date.parse(state.stageEndsAt) - serverNow) / 1000) };
    }
    if (state.pausedSeconds === null) return state;
    return { ...state, stageEndsAt: new Date(serverNow + state.pausedSeconds * 1000).toISOString(), pausedSeconds: null };
}

/** Starts a line in the private notes: when it was and what was going on. */
export function noteStamp(state: Pick<InterviewState, "startedAt" | "stage"> & { offset: number }, track: Track | null, now: number): string {
    if (!state.startedAt) return "";
    const minute = Math.max(0, Math.floor((now + state.offset - Date.parse(state.startedAt)) / 60_000));
    return `[${minute} min, ${stagesFor(track).find((s) => s.id === state.stage)?.label}] `;
}

/** What the server will answer, so a click shows at once. Its answer replaces this. */
export function withStage<T extends InterviewState & { offset: number }>(state: T, stage: InterviewStage, minutes: number | undefined, now: number): T {
    const serverNow = now + state.offset;
    const iso = new Date(serverNow).toISOString();
    return {
        ...state,
        stage,
        pausedSeconds: null,
        stageEndsAt: minutes && stage !== "DONE" ? new Date(serverNow + minutes * 60_000).toISOString() : null,
        startedAt: state.startedAt ?? iso,
        endedAt: stage === "DONE" ? iso : null,
    };
}

export function formatSeconds(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Minutes to ask for so that the countdown grows by `extra`. The server accepts up to 180. */
export const extendedMinutes = (left: number | null, extra: number) => Math.min(180, (left ?? 0) / 60 + extra);
