import { LLD_PROBLEMS } from "./lld-problems";
import { SYSTEM_DESIGN_PROBLEMS } from "./problems";
import { ROUNDS, type Difficulty, type RoundInfo, type TrackId } from "./rounds";

export type { Difficulty, TrackId };

export interface PracticeProblem {
    id: string;
    title: string;
    difficulty: Difficulty;
    description: string;
}

export interface PracticeTrack extends RoundInfo {
    problems: PracticeProblem[];
}

const PROBLEMS: Record<TrackId, PracticeProblem[]> = { hld: SYSTEM_DESIGN_PROBLEMS, lld: LLD_PROBLEMS };

export const PRACTICE_TRACKS: PracticeTrack[] = ROUNDS.map((round) => ({
    ...round,
    problems: PROBLEMS[round.id].map(({ id, title, difficulty, description }) => ({ id, title, difficulty, description })),
}));
