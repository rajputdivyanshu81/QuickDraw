import { HINT_LIMITS } from "@repo/common/ai";
import type { RunOutcome, RunResult } from "@repo/common/run";
import { inputsOf } from "@/config/dsa-cases";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import type { Value } from "@/config/dsa-tests";
import type { CaseResult, TestReport } from "./types";

/** Says in words what a run did, for the result panel and for an AI hint. */

/** "run" tries some cases, "test" is Submit with all of them. */
export type RunKind = "run" | "test";
export type RunEnd = { type: "result"; result: RunResult } | { type: "report"; report: TestReport };

/** A run that came to its end. In the editor there can be newer code already. */
export interface FinishedRun {
    kind: RunKind;
    problemId: string | null;
    /** The file that ran, and what was in it. */
    name: string;
    code: string;
    end: RunEnd;
}

export const OUTCOME_TEXT: Record<RunOutcome, string> = {
    finished: "Finished",
    compile_error: "Did not compile",
    crashed: "Stopped with an error",
    stopped: "Stopped: it took too long or used too much memory",
    too_much_output: "Stopped: it printed too much"
};

export const CASE_TEXT: Record<CaseResult["state"], string> = {
    answered: "Your answer",
    passed: "Passed",
    wrong: "Wrong answer",
    error: "Stopped with an error",
    timeout: "Took too long",
    not_run: "Not run, because the program ended before it"
};

/** Written as in the examples of a problem. */
const show = (value: Value): string => Array.isArray(value) ? `[${value.map(show).join(", ")}]` : JSON.stringify(value);

/** Every test passed. */
export const isAccepted = ({ run, cases }: TestReport) => run.outcome !== "compile_error" && cases.length > 0 && cases.every((c) => c.state === "passed");

const isFailed = ({ state }: CaseResult) => state !== "passed" && state !== "answered";

/** Did the code do what it should? null when nobody knows that, for example with test cases of their own. */
export function wasRight(end: RunEnd): boolean | null {
    const { outcome } = end.type === "report" ? end.report.run : end.result;
    const cases = end.type === "report" ? end.report.cases : [];
    if (!cases.length) return outcome === "finished" ? null : false;
    if (cases.some(isFailed)) return false;
    return cases.some((c) => c.state === "passed") ? true : null;
}

export function summaryOf(kind: RunKind, end: RunEnd): string {
    if (end.type === "result") return OUTCOME_TEXT[end.result.outcome];
    const { run, cases } = end.report;
    if (run.outcome === "compile_error" || !cases.length) return OUTCOME_TEXT[run.outcome];
    const checked = cases.filter((c) => c.case.expected !== undefined);
    const passed = checked.filter((c) => c.state === "passed").length;
    const count = `${passed} of ${checked.length} tests passed`;
    if (kind === "test") return passed === cases.length ? `Accepted: ${count}` : `Not accepted: ${count}`;
    if (checked.length) return count;
    return cases.every((c) => c.state === "answered") ? "Finished" : OUTCOME_TEXT.crashed;
}

/** What went into a test and what came out, each with its label. */
export function rowsOf(result: CaseResult, problemId: string | null): [label: string, text: string][] {
    const { state } = result;
    const example = DSA_PROBLEMS.find((p) => p.id === problemId)?.examples[0];
    const names = example ? inputsOf(example).map(([name]) => name) : [];
    const rows = result.case.args.map((arg, i): [string, string] => ["Input", `${names[i] ?? i + 1} = ${show(arg)}`]);
    if (result.case.expected !== undefined) rows.push(["Expected", show(result.case.expected)]);
    if (state === "passed" || state === "wrong" || state === "answered") rows.push(["Your answer", show(result.value)]);
    if (state === "error") rows.push(["Error", result.message]);
    return rows;
}

const cut = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);
/** An error often says the most in its last line. */
const cutMiddle = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max / 2)}\n…\n${text.slice(3 - max / 2)}`);

/**
 * The result as one short text: the summary, and then the error or the first test that failed. `isOld` says that the
 * code is another one now, or the AI would talk about mistakes that are gone.
 */
export function resultText({ kind, problemId, end }: FinishedRun, isOld: boolean): string {
    const { outcome, errors } = end.type === "report" ? end.report.run : end.result;
    const cases = end.type === "report" ? end.report.cases : [];
    const lines = [`${kind === "test" ? "Submit" : "Run"}: ${summaryOf(kind, end)}`];
    if (isOld) lines.push("The code has changed since this run.");
    if (outcome !== "finished" && outcome !== "compile_error" && cases.length) lines.push(OUTCOME_TEXT[outcome]);
    if (outcome !== "finished" && errors.trim()) lines.push(cutMiddle(errors.trim(), outcome === "compile_error" ? 1_200 : 400));

    const failed = cases.findIndex(isFailed);
    if (failed >= 0) {
        const rows = rowsOf(cases[failed]!, problemId);
        lines.push(`The first test that failed is test ${failed + 1} of ${cases.length}: ${CASE_TEXT[cases[failed]!.state]}`);
        // Each one is cut, so that a long input leaves room for the answer
        lines.push(...rows.map(([label, text]) => `${label}: ${cut(text, Math.floor(800 / rows.length))}`));
    }
    return cut(lines.join("\n"), HINT_LIMITS.result);
}
