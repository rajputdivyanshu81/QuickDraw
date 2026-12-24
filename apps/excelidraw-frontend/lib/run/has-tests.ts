import { DSA_PROBLEMS } from "@/config/dsa-problems";

/** Every problem has tests. They are not imported here, because only a room where code runs needs them. */
export function hasTests(problemId: string | null): problemId is string {
    return DSA_PROBLEMS.some((p) => p.id === problemId);
}
