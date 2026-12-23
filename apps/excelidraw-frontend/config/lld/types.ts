/**
 * Public briefs for low-level design interviews. Candidates can read everything in this file,
 * so it must not name classes, patterns, follow-ups or what an interviewer hopes to hear.
 * The interviewer's material lives in http-backend and is keyed by the same ids.
 */
export interface LldProblem {
    id: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    description: string;
    requirements: string[];
    constraints: string[];
}
