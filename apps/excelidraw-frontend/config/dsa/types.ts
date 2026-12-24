/**
 * Coding problems for the DSA screen. Candidates can read everything in the files of this folder,
 * so they must not hold hints, solutions or the name of a technique.
 */
export interface DsaExample {
    input: string;
    output: string;
    explanation: string;
}

export interface DsaProblem {
    id: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    description: string;
    examples: DsaExample[];
    constraints: string[];
}
