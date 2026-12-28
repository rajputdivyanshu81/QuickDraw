import { expect, it } from "vitest";
import { HINT_LIMITS } from "@repo/common/ai";
import type { RunOutcome, RunResult } from "@repo/common/run";
import { resultText, wasRight, type FinishedRun } from "./result-text";
import type { CaseResult } from "./types";

const run = (outcome: RunOutcome = "finished", errors = ""): RunResult => ({ outcome, output: "", errors });
const ended = (cases: CaseResult[], result = run(), kind: FinishedRun["kind"] = "test"): FinishedRun =>
    ({ kind, problemId: "two-sum", name: "two-sum.py", code: "x", end: { type: "report", report: { run: result, cases } } });
const given = { args: [[4, 9], 7], expected: [2, 3] };
const passed: CaseResult = { case: given, state: "passed", value: [2, 3] };
const wrong: CaseResult = { case: given, state: "wrong", value: [0, 1] };
const answered: CaseResult = { case: { args: [[4, 9], 7] }, state: "answered", value: [0, 1] };

it("tells the summary and the first test that failed", () => {
    expect(resultText(ended([passed, wrong, { case: given, state: "timeout" }]), false).split("\n")).toEqual([
        "Submit: Not accepted: 1 of 3 tests passed",
        "The first test that failed is test 2 of 3: Wrong answer",
        "Input: nums = [4, 9]",
        "Input: target = 7",
        "Expected: [2, 3]",
        "Your answer: [0, 1]",
    ]);
    expect(resultText(ended([passed], run(), "run"), false)).toBe("Run: 1 of 1 tests passed");
    expect(resultText(ended([passed]), false)).toBe("Submit: Accepted: 1 of 1 tests passed");
});

it("says when the code is another one now", () => {
    expect(resultText(ended([wrong]), true).split("\n")[1]).toBe("The code has changed since this run.");
    expect(resultText(ended([wrong]), false)).not.toContain("changed");
});

it("tells why it did not compile, or why the program ended", () => {
    expect(resultText(ended([], run("compile_error", "line 2: ';' expected\n")), false)).toBe("Submit: Did not compile\nline 2: ';' expected");
    expect(resultText(ended([passed, { case: given, state: "not_run" }], run("crashed", "Killed")), false)).toContain(
        "Stopped with an error\nKilled\nThe first test that failed is test 2 of 2: Not run, because the program ended before it");
    expect(resultText(ended([{ case: given, state: "error", message: "KeyError: 7" }]), false)).toContain("Error: KeyError: 7");
    // Of a program that worked, the warnings are not worth the room
    expect(resultText(ended([passed], run("finished", "a warning")), false)).not.toContain("warning");
    const alone: FinishedRun = { ...ended([]), kind: "run", end: { type: "result", result: run("crashed", "boom") } };
    expect(resultText(alone, false)).toBe("Run: Stopped with an error\nboom");
});

it("is never too long, and a long input leaves room for the answer", () => {
    const long = Array.from({ length: 5_000 }, (_, i) => i);
    const text = resultText(ended([{ case: { args: [long, 7], expected: long }, state: "wrong", value: [0, 1] }], run("crashed", "e".repeat(9_000))), true);
    expect(text.length).toBeLessThanOrEqual(HINT_LIMITS.result);
    expect(text).toContain("Input: nums = [0, 1, 2");
    expect(text).toContain("Your answer: [0, 1]");
    const errors = resultText(ended([], run("compile_error", `first ${"e".repeat(9_000)} last`)), true);
    expect(errors.length).toBeLessThanOrEqual(HINT_LIMITS.result);
    expect(errors).toContain("first eee");
    expect(errors.endsWith("eee last")).toBe(true);
});

it("knows whether the code was right", () => {
    const right = (cases: CaseResult[], result?: RunResult) => wasRight(ended(cases, result).end);
    expect([right([passed]), right([passed, answered])]).toEqual([true, true]);
    expect([right([passed, wrong]), right([{ case: given, state: "timeout" }]), right([], run("compile_error")), right([], run("stopped"))]).toEqual([false, false, false, false]);
    // With test cases of their own nobody knows
    expect([right([answered]), wasRight({ type: "result", result: run() })]).toEqual([null, null]);
    expect(wasRight({ type: "result", result: run("crashed") })).toBe(false);
});
