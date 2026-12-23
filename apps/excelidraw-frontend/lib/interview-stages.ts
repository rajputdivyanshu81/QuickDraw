import { INTERVIEW_STAGES, type InterviewStage, type InterviewState } from "@repo/common/types";

export interface StageInfo {
    id: InterviewStage;
    label: string;
    minutes: number;
    goal: string;
}

type Track = "HLD" | "LLD";

const LLD: Record<InterviewStage, Omit<StageInfo, "id">> = {
    CLARIFY: { label: "Clarify", minutes: 5, goal: "Ask about scope and state what you assume." },
    ENTITIES: { label: "Classes", minutes: 10, goal: "List the main classes and what each one is responsible for." },
    DIAGRAM: { label: "Diagram", minutes: 15, goal: "Draw the classes and connect them." },
    CODE: { label: "Code", minutes: 20, goal: "Write the core classes and methods." },
    EXTEND: { label: "Extend", minutes: 10, goal: "Handle a new requirement." },
    DONE: { label: "Finished", minutes: 0, goal: "The interview is over." },
};
const HLD: typeof LLD = {
    ...LLD,
    ENTITIES: { label: "Outline", minutes: 10, goal: "List the main services, data and APIs." },
    DIAGRAM: { label: "Architecture", minutes: 15, goal: "Draw how requests and data flow." },
    CODE: { label: "Deep dive", minutes: 20, goal: "Go into detail on the hardest parts." },
};

export function stagesFor(track: Track | null): StageInfo[] {
    const info = track === "HLD" ? HLD : LLD;
    return INTERVIEW_STAGES.map((id) => ({ id, ...info[id] }));
}

/** How far this computer's clock is behind the server's, in milliseconds. */
export const clockOffset = (state: InterviewState, receivedAt: number) => Date.parse(state.serverNow) - receivedAt;

/** Whole seconds left, 0 once time is up, or null when there is no countdown. */
export function secondsLeft(stageEndsAt: string | null, offset: number, now: number): number | null {
    if (!stageEndsAt) return null;
    return Math.max(0, Math.ceil((Date.parse(stageEndsAt) - (now + offset)) / 1000));
}

/** What the server will answer, so a click shows at once. Its answer replaces this. */
export function withStage<T extends InterviewState & { offset: number }>(state: T, stage: InterviewStage, minutes: number | undefined, now: number): T {
    const serverNow = now + state.offset;
    const iso = new Date(serverNow).toISOString();
    return {
        ...state,
        stage,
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
