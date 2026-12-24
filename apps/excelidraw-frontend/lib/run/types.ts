import type { CodeLanguage } from "@repo/common/code";
import type { RunResult } from "@repo/common/run";
import type { ProblemTests, Value } from "@/config/dsa-tests";

/** What a person wrote to try. Only for the examples of a problem it is known what comes out. */
export interface OwnCase {
    args: Value[];
    expected?: Value;
}

export type RunLanguage = Exclude<CodeLanguage, "text">;

/** Turns a file into a program that runs every case, and makes the starter code. One per language. */
export interface TestWriter {
    /** Only what the person has to write, with the node classes it needs. No main part: the tests call it. */
    starter(tests: ProblemTests): string;
    /**
     * The person's code with the tests around it. Their lines keep their numbers and columns in
     * error messages. Their own main part does not run.
     *
     * After each case it prints one line of its own, and flushes it:
     *   `<mark>{"case":0,"value":<the answer as JSON>}`
     *   `<mark>{"case":0,"error":"<name and message>"}`    when the code threw something
     *   `<mark>{"case":0,"timeout":true}`                  then it exits, without the later cases
     * The line starts on a new line even if the code printed text without one. An answer is written
     * with at most MAX_ANSWER_VALUES values and MAX_ANSWER_VALUES nodes, because a wrong linked list
     * can go round in a circle.
     */
    program(code: string, tests: ProblemTests, cases: OwnCase[], mark: string): string;
}

export const MAX_ANSWER_VALUES = 2000;
/** For all cases of one run. The service for Java and C++ gives up much later. */
export const TEST_SECONDS = 8;

export type CaseResult = { case: OwnCase } & (
    /** The right answer is not known */
    | { state: "answered"; value: Value }
    | { state: "passed" | "wrong"; value: Value }
    | { state: "error"; message: string }
    /** Took too long */
    | { state: "timeout" }
    /** Never reached, because the program ended before it */
    | { state: "not_run" });

export interface TestReport {
    /** What the program did as a whole. `output` holds only what the person's own code printed. */
    run: RunResult;
    /** Empty when it did not compile. */
    cases: CaseResult[];
}
