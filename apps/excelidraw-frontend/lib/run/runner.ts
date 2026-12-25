import { CODE_LANGUAGE_INFO } from "@repo/common/code";
import type { RunCode, RunResult } from "@repo/common/run";
import { caseOf } from "@/config/dsa-cases";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { DSA_TESTS, type ProblemTests, type Signature, type TestCase, type Value } from "@/config/dsa-tests";
import { createBrowser, orAbort, randomHex, type Browser, type RunOptions } from "./browser";
import { isRight } from "./compare";
import { cppTests } from "./cpp";
import { javaTests, plainJava } from "./java";
import { parseOwnCases } from "./own-cases";
import { pythonTests } from "./python";
import { removeExports, typescriptTests } from "./typescript";
import type { CaseResult, OwnCase, RunLanguage, TestReport, TestWriter } from "./types";

export { hasTests } from "./has-tests";
export type { RunOptions, RunStage } from "./browser";

/** This file brings everything that runs code: load it with import() when somebody needs it. */

export interface CodeToRun {
    language: RunLanguage;
    name: string;
    code: string;
}

export interface Runner {
    run(file: CodeToRun, input: string, options: RunOptions): Promise<RunResult>;
    /** With `own`, one case for each line, only those run. Without it all cases of the problem do. */
    test(file: CodeToRun, problemId: string, own: string | null, options: RunOptions): Promise<TestReport>;
    dispose(): void;
}

const WRITERS: Record<RunLanguage, TestWriter> = {
    java: javaTests,
    python: pythonTests,
    cpp: cppTests,
    typescript: typescriptTests,
};

const examplesOf = (problemId: string) => DSA_PROBLEMS.find((p) => p.id === problemId)?.examples ?? [];

/** The examples of the problem, which candidates can read, and then the further cases. */
export function casesOf(problemId: string): TestCase[] {
    return [...examplesOf(problemId).map(caseOf), ...DSA_TESTS[problemId].cases];
}

export function starterName(problemId: string, language: RunLanguage): string {
    const snake = problemId.replaceAll("-", "_");
    const pascal = `-${problemId}`.replace(/-(.)/g, (_, letter: string) => letter.toUpperCase());
    const base = { java: pascal, python: snake, cpp: snake, typescript: pascal[0].toLowerCase() + pascal.slice(1) }[language];
    return `${base}.${CODE_LANGUAGE_INFO[language].extension}`;
}

export function starterFile(problemId: string, language: RunLanguage): { name: string; text: string } {
    return { name: starterName(problemId, language), text: WRITERS[language].starter(DSA_TESTS[problemId]) };
}

/** What a mark line says about its case, or null if it says nothing. */
function readAnswer(text: string, cases: OwnCase[], signature: Signature): { index: number; result: CaseResult } | null {
    let line: { case?: unknown; value?: Value; error?: unknown; timeout?: unknown } | null;
    try {
        line = JSON.parse(text);
    } catch {
        return null;
    }
    const index = line?.case;
    if (!line || typeof index !== "number" || !Object.hasOwn(cases, index)) return null;
    const test = cases[index];
    if (line.value !== undefined) {
        if (test.expected === undefined) return { index, result: { case: test, state: "answered", value: line.value } };
        const state = isRight(line.value, test.expected, signature) ? "passed" : "wrong";
        return { index, result: { case: test, state, value: line.value } };
    }
    if (typeof line.error === "string") return { index, result: { case: test, state: "error", message: line.error } };
    return line.timeout === true ? { index, result: { case: test, state: "timeout" } } : null;
}

/** Takes the mark lines out of the output. Only the first one of a case counts. */
export function makeReport(run: RunResult, cases: OwnCase[], mark: string, signature: Signature): TestReport {
    if (run.outcome === "compile_error") return { run, cases: [] };
    const results = new Map<number, CaseResult>();
    let output = "";
    for (const line of run.output.split(/(?<=\n)/)) {
        const at = line.indexOf(mark);
        if (at < 0) {
            output += line;
            continue;
        }
        output += line.slice(0, at);
        const answer = readAnswer(line.slice(at + mark.length), cases, signature);
        if (answer && !results.has(answer.index)) results.set(answer.index, answer.result);
    }

    const missing = cases.findIndex((_, i) => !results.has(i));
    const isStopped = run.outcome === "stopped" && ![...results.values()].some((r) => r.state === "timeout");
    if (isStopped && missing >= 0) results.set(missing, { case: cases[missing], state: "timeout" });
    return {
        run: { ...run, output },
        cases: cases.map((test, i) => results.get(i) ?? { case: test, state: "not_run" }),
    };
}

/** A compiler would complain about our code instead of saying what is missing. */
function checkNames({ code, language }: CodeToRun, { name, then, methods }: ProblemTests) {
    const isServer = language === "java" || language === "cpp";
    const missing = [...(isServer && !methods ? ["Solution"] : []), name, ...(then ? [then] : [])].find((n) => !new RegExp(`\\b${n}\\b`).test(code));
    if (missing) throw new Error(`This file has no ${missing}, which the tests call. "Starter code" gives you a file with it.`);
}

/** `server` sends Java and C++ to POST /code/run. */
export function createRunner(
    server: (body: RunCode, signal: AbortSignal) => Promise<RunResult>,
    browser: Browser = createBrowser(),
): Runner {
    async function start(file: CodeToRun, code: string, input: string, options: RunOptions): Promise<RunResult> {
        const { language, name } = file;
        await orAbort(Promise.resolve(), options.signal);
        if (language === "python" || language === "typescript") {
            return browser[language]({ code, own: file.code, name, input }, options);
        }
        options.onStage?.("running");
        const result = await orAbort(server({ language, code, input }, options.signal), options.signal);
        // The service has its own names for the file
        return { ...result, errors: result.errors.replace(/\bprog\.(java|cc)\b/g, () => name) };
    }

    return {
        run(file, input, options) {
            const { language, code } = file;
            const program = language === "java" ? plainJava(code) : language === "typescript" ? removeExports(code) : code;
            return start(file, program, input, options);
        },
        async test(file, problemId, own, options) {
            const tests = DSA_TESTS[problemId];
            checkNames(file, tests);
            const cases = own === null ? casesOf(problemId) : parseOwnCases(own, tests, examplesOf(problemId));
            // The code must not be able to guess it and write its own results
            const mark = `case${randomHex()}:`;
            const program = WRITERS[file.language].program(file.code, tests, cases, mark);
            return makeReport(await start(file, program, "", options), cases, mark, tests);
        },
        dispose: () => browser.dispose(),
    };
}
