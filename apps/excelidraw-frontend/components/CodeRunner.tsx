"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FilePlus2, ListChecks, Play, RotateCcw, Square, X } from "lucide-react";
import { MAX_RUN_INPUT_CHARS, MAX_RUN_OUTPUT_CHARS, SERVER_RUN_LANGUAGES, type RunOutcome, type RunResult } from "@repo/common/run";
import { inputsOf } from "@/config/dsa-cases";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import type { Value } from "@/config/dsa-tests";
import type { SaveResult } from "@/hooks/useDsaProgress";
import { useInterviewsApi } from "@/hooks/useInterviews";
import type { CodeFile } from "@/lib/code-files";
import { InterviewApiError } from "@/lib/interviews-api";
import { hasTests } from "@/lib/run/has-tests";
import type { Runner, RunStage } from "@/lib/run/runner";
import type { CaseResult, TestReport } from "@/lib/run/types";

type Kind = "run" | "test";

export interface RunSettings {
    problemId: string | null;
    /** Saves what Submit said. Leave out where nothing is kept. */
    onSubmitted?: SaveResult;
    /** Alone with one problem: the test cases are in view, and there is one file for each language. */
    isPractice?: boolean;
}

/** Every test passed. */
const isAccepted = ({ run, cases }: TestReport) => run.outcome !== "compile_error" && cases.length > 0 && cases.every((c) => c.state === "passed");

/** The last run. It keeps the name and the problem it was started with, because both can change meanwhile. */
interface Shown {
    kind: Kind;
    name: string;
    problemId: string | null;
    /** Submit gave a result, but it is not in the list of solved problems. */
    unsaved?: boolean;
    state:
        | { type: "busy"; text: string }
        | { type: "result"; result: RunResult }
        | { type: "report"; report: TestReport }
        | { type: "failed"; message: string }
        | { type: "cancelled" };
}

const OUTCOME_TEXT: Record<RunOutcome, string> = {
    finished: "Finished",
    compile_error: "Did not compile",
    crashed: "Stopped with an error",
    stopped: "Stopped: it took too long or used too much memory",
    too_much_output: "Stopped: it printed too much"
};

const CASE_TEXT: Record<CaseResult["state"], string> = {
    answered: "Your answer",
    passed: "Passed",
    wrong: "Wrong answer",
    error: "Stopped with an error",
    timeout: "Took too long",
    not_run: "Not run, because the program ended before it"
};

/** Written as in the examples of a problem. */
const show = (value: Value): string => Array.isArray(value) ? `[${value.map(show).join(", ")}]` : JSON.stringify(value);

function summary({ kind, state }: Shown): string {
    switch (state.type) {
        case "busy": return state.text;
        case "result": return OUTCOME_TEXT[state.result.outcome];
        case "report": {
            const { run, cases } = state.report;
            if (run.outcome === "compile_error" || !cases.length) return OUTCOME_TEXT[run.outcome];
            const checked = cases.filter((c) => c.case.expected !== undefined);
            const passed = checked.filter((c) => c.state === "passed").length;
            const count = `${passed} of ${checked.length} tests passed`;
            if (kind === "test") return passed === cases.length ? `Accepted: ${count}` : `Not accepted: ${count}`;
            if (checked.length) return count;
            return cases.every((c) => c.state === "answered") ? "Finished" : OUTCOME_TEXT.crashed;
        }
        case "failed": return "Could not run";
        case "cancelled": return "You stopped it";
    }
}

/** The runner throws plain errors with a text for people. Any other kind is technical, such as a part of the site that did not load. */
const reason = (e: unknown) => e instanceof InterviewApiError || (e instanceof Error && e.name === "Error")
    ? e.message
    : "The code could not be started. Check your connection and try again.";

/** Everything about running code, for one person. The input and the last result stay while they look at another screen. */
export function useCodeRunner(file: CodeFile | null, on: RunSettings | undefined) {
    const api = useInterviewsApi();
    const [input, setInput] = useState("");
    /** Test cases that this person changed, by problem. */
    const [changed, setChanged] = useState<Record<string, string>>({});
    const [part, setPart] = useState<"input" | "result" | null>(on?.isPractice ? "input" : null);
    const [shown, setShown] = useState<Shown | null>(null);
    const runner = useRef<Runner | null>(null);
    /** Of the run in progress. An answer that comes for another one is too late. */
    const current = useRef<AbortController | null>(null);

    const hadPython = useRef(false);

    const enabled = !!on;
    const problemId = on?.problemId ?? null;
    const examples = hasTests(problemId) ? DSA_PROBLEMS.find((p) => p.id === problemId)!.examples.map((e) => e.input).join("\n") : null;
    /** null when the open file runs as a program of its own. */
    const cases = examples === null ? null : changed[problemId!] ?? examples;
    const setCases = (text: string | null) => setChanged(({ [problemId!]: _, ...others }) => (text === null ? others : { ...others, [problemId!]: text }));

    const stop = () => {
        if (!current.current) return;
        current.current.abort();
        current.current = null;
        setShown((old) => old && { ...old, state: { type: "cancelled" } });
    };
    const start = async (kind: Kind) => {
        if (current.current || !file || file.language === "text") return;
        // Read now, because others can keep typing
        const toRun = { language: file.language, name: file.name, code: file.text.toString() };
        const own = new AbortController();
        const report = (state: Shown["state"]) => setShown({ kind, name: toRun.name, problemId, state });
        const save = on?.onSubmitted;
        setPart("result");
        if (!toRun.code.trim()) return report({ type: "failed", message: "This file is empty. Write some code first." });

        current.current = own;
        const onStage = (stage: RunStage) => {
            if (current.current !== own) return;
            if (stage === "loading") return report({ type: "busy", text: `Getting Python ready.${hadPython.current ? "" : " This happens once and can take some seconds."}` });
            if (toRun.language === "python") hadPython.current = true;
            report({ type: "busy", text: `Running ${toRun.name}...` });
        };
        report({ type: "busy", text: `Running ${toRun.name}...` });
        let end: Shown["state"];
        try {
            const { createRunner } = await import("@/lib/run/runner");
            if (own.signal.aborted) return;
            runner.current ??= createRunner(api.runCode);
            const options = { signal: own.signal, onStage };
            end = cases !== null
                ? { type: "report", report: await runner.current.test(toRun, problemId!, kind === "test" ? null : cases, options) }
                : { type: "result", result: await runner.current.run(toRun, input, options) };
        } catch (e) {
            end = { type: "failed", message: reason(e) };
        }
        if (current.current !== own) return;
        current.current = null;
        report(end);
        if (kind !== "test" || end.type !== "report" || !save) return;
        // After the result is on screen, so a slow or failed save cannot touch it
        const { cases: checked } = end.report;
        const saved = await save(problemId!, {
            solved: isAccepted(end.report), language: toRun.language,
            submission: { code: toRun.code, passed: checked.filter((c) => c.state === "passed").length, total: checked.length }
        });
        if (!saved) setShown((now) => now && now.state === end ? { ...now, unsaved: true } : now);
    };

    // Without the buttons nobody could stop it
    useEffect(() => {
        if (!enabled) stop();
    }, [enabled]);
    useEffect(() => () => {
        current.current?.abort();
        current.current = null;
        runner.current?.dispose();
        runner.current = null;
    }, []);

    return { isPractice: !!on?.isPractice, input, setInput, cases, setCases, isChanged: cases !== examples, part, setPart, shown, problemId, start, stop, busy: shown?.state.type === "busy" ? shown.kind : null };
}

type CodeRunner = ReturnType<typeof useCodeRunner>;

const TOGGLE_ID = "run-panel-toggle";
const PANEL_ID = "run-panel";

export function RunBar({ runner, file, fileCount, canAdd, onStarter }: {
    runner: CodeRunner;
    /** The open file. */
    file: CodeFile | null;
    fileCount: number;
    canAdd: boolean;
    onStarter: () => void;
}) {
    const { isPractice, busy, shown, part, setPart, problemId, start, stop } = runner;
    const testable = hasTests(problemId);
    const runnable = !!file && file.language !== "text";

    const notes = [
        file?.language === "text" && "Pseudocode cannot be run. Open a file in another language, or change the language of this one.",
        runnable && fileCount > 1 && !isPractice && "Only the open file runs.",
        runnable && (SERVER_RUN_LANGUAGES as readonly string[]).includes(file.language)
            && "Java and C++ code is sent to an outside service, Compiler Explorer or Wandbox, to run it."
    ].filter(Boolean).join(" ");

    /** The pressed button turns into Stop, so it keeps the focus. */
    const button = (kind: Kind, label: string, title: string, icon: ReactNode, look: string) => (
        <button
            type="button"
            disabled={busy ? busy !== kind : !runnable}
            aria-describedby={notes ? "run-notes" : undefined}
            title={busy === kind ? undefined : title}
            onClick={(e) => {
                // The second half of a double click would undo the first
                if (e.detail > 1) return;
                if (busy === kind) stop();
                else void start(kind);
            }}
            className={`rm-btn ${look}`}
        >
            {busy === kind ? <><Square aria-hidden="true" /> Stop</> : <>{icon} {label}</>}
        </button>
    );

    // Sticky, so that Stop stays in reach where the editor has to scroll
    return (
        <div role="group" aria-label="Run the code" className="sticky top-0 z-10 shrink-0 border-b border-rule bg-board px-2 py-1.5">
            <div className="flex flex-wrap items-center gap-2">
                {button("run", "Run", `${testable ? "Try your code with the test cases below" : "Run the open file"} (Ctrl+Enter, or Cmd+Enter on a Mac)`, <Play aria-hidden="true" />, "rm-btn-main min-w-[84px]")}
                {(testable || busy === "test") && button("test", "Submit", "Check your code with all tests of the problem", <ListChecks aria-hidden="true" />, "min-w-[100px]")}
                {testable && (
                    <button type="button" disabled={!canAdd} onClick={onStarter} title={isPractice ? "Delete your code for this problem and begin with fresh code" : "Add a new file with the function to write for this problem"} className="rm-btn">
                        {isPractice ? <><RotateCcw aria-hidden="true" /> Start again</> : <><FilePlus2 aria-hidden="true" /> Starter code</>}
                    </button>
                )}
                <button
                    type="button"
                    id={TOGGLE_ID}
                    aria-expanded={part !== null}
                    aria-controls={part ? PANEL_ID : undefined}
                    onClick={() => setPart(part ? null : shown ? "result" : "input")}
                    className="rm-btn ml-auto"
                >
                    {testable ? "Test cases and result" : "Input and result"}
                </button>
            </div>
            {notes && <p id="run-notes" className="mt-1.5 text-[13px] text-muted">{notes}</p>}
            <p role="status" className="sr-only">{shown && `${shown.name}: ${shown.state.type === "failed" ? shown.state.message : summary(shown)}`}</p>
        </div>
    );
}

export function RunPanel({ runner }: { runner: CodeRunner }) {
    const { input, setInput, cases, setCases, isChanged, part, setPart, shown, busy } = runner;
    const title = cases === null ? "Input" : "Test cases";
    const panel = useRef<HTMLElement>(null);
    // On a phone the editor above can push it out of sight
    useEffect(() => {
        if (part) panel.current?.scrollIntoView?.({ block: "nearest" });
    }, [part, busy]);
    if (!part) return null;

    return (
        <section ref={panel} id={PANEL_ID} aria-label={`${title} and result`} className="flex h-[40%] min-h-40 shrink-0 flex-col border-t border-line">
            <div className="flex shrink-0 items-center border-b border-rule px-2 py-1">
                <button type="button" aria-pressed={part === "input"} onClick={() => setPart("input")} className="rm-tab">{title}</button>
                <button type="button" aria-pressed={part === "result"} onClick={() => setPart("result")} className="rm-tab">Result</button>
                <button
                    type="button"
                    aria-label={`Close ${title.toLowerCase()} and result`}
                    title="Close"
                    onClick={() => {
                        setPart(null);
                        document.getElementById(TOGGLE_ID)?.focus();
                    }}
                    className="rm-icon ml-auto"
                >
                    <X />
                </button>
            </div>
            {part === "input" ? (
                <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3">
                    <div className="flex items-baseline justify-between gap-3">
                        <label htmlFor="run-input" className="text-sm font-bold">{cases === null ? "What your program reads" : "One test case in each line"}</label>
                        {isChanged && <button type="button" onClick={() => setCases(null)} className="rm-link text-[13px]">Put the examples back</button>}
                    </div>
                    <textarea
                        id="run-input"
                        value={cases ?? input}
                        maxLength={MAX_RUN_INPUT_CHARS}
                        wrap={cases === null ? undefined : "off"}
                        onChange={(e) => (cases === null ? setInput : setCases)(e.target.value)}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        aria-describedby="run-input-help"
                        className="rm-field min-h-16 flex-1 resize-none font-mono"
                    />
                    <p id="run-input-help" className="text-[13px] text-muted">{cases === null ? "Run gives this text to your program." : "Run tries these. Change them or add your own, written the same way. Submit checks all tests of the problem."}</p>
                </div>
            ) : (
                <div data-paper-text className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-2.5 text-sm">
                    {shown ? <Result shown={shown} isPractice={runner.isPractice} /> : <p className="text-muted">Nothing has run yet.</p>}
                </div>
            )}
        </section>
    );
}

function Result({ shown, isPractice }: { shown: Shown; isPractice: boolean }) {
    const { state, name } = shown;
    const ended = state.type === "result" || state.type === "report";
    return (
        <>
            <header>
                <h3 className="text-[17px] font-bold">{summary(shown)}</h3>
                <p className="text-[13px] text-muted">
                    {shown.kind === "test" ? "All tests with" : "Run of"} <span className="font-mono [overflow-wrap:anywhere]">{name}</span>.{ended && !isPractice && " Only you see this result."}
                </p>
            </header>
            {shown.unsaved && <p role="status" className="text-marigold">This result could not be saved to your problems. Press Submit again to save it.</p>}
            {state.type === "failed" && <p className="text-warn">{state.message}</p>}
            {state.type === "result" && <RunOutput result={state.result} />}
            {state.type === "report" && <Report report={state.report} problemId={shown.problemId} />}
        </>
    );
}

function Printed({ title, text, cut = text.length >= MAX_RUN_OUTPUT_CHARS }: { title: string; text: string; cut?: boolean }) {
    return (
        <section>
            <h4 className="mb-1 font-bold">{title}</h4>
            <pre className="whitespace-pre-wrap border border-rule bg-raised px-3 py-2 font-mono text-[13px] [overflow-wrap:anywhere]">{text}</pre>
            {cut && <p className="mt-1 text-[13px] text-marigold">This text was too long. Only the first part is shown.</p>}
        </section>
    );
}

function RunOutput({ result: { outcome, output, errors } }: { result: RunResult }) {
    return (
        <>
            {output ? <Printed title="Output" text={output} /> : outcome !== "compile_error" && <p>Your code printed nothing.</p>}
            {errors && <Printed title={outcome === "finished" ? "Errors and warnings" : "Errors"} text={errors} />}
        </>
    );
}

function Report({ report: { run, cases }, problemId }: { report: TestReport; problemId: string | null }) {
    if (run.outcome === "compile_error") return run.errors && <Printed title="Errors" text={run.errors} />;
    const ended = run.outcome === "finished";
    return (
        <>
            {!ended && cases.length > 0 && <p className="text-warn">{OUTCOME_TEXT[run.outcome]}</p>}
            {/* It explains why the later tests did not run */}
            {!ended && run.errors && <Printed title="Errors" text={run.errors} />}
            {cases.length > 0 && (
                <ol className="border-t border-rule">
                    {cases.map((result, i) => <li key={i} className="border-b border-rule"><Case number={i + 1} result={result} problemId={problemId} /></li>)}
                </ol>
            )}
            {run.output && <Printed title="What your code printed" text={run.output} cut={run.outcome === "too_much_output"} />}
            {ended && run.errors && <Printed title="Errors and warnings" text={run.errors} />}
        </>
    );
}

function Case({ number, result, problemId }: { number: number; result: CaseResult; problemId: string | null }) {
    const { state } = result;
    const example = DSA_PROBLEMS.find((p) => p.id === problemId)?.examples[0];
    const names = example ? inputsOf(example).map(([name]) => name) : [];
    const rows: [string, string][] = [
        ...result.case.args.map((arg, i): [string, string] => ["Input", `${names[i] ?? i + 1} = ${show(arg)}`]),
    ];
    if (result.case.expected !== undefined) rows.push(["Expected", show(result.case.expected)]);
    if (state === "passed" || state === "wrong" || state === "answered") rows.push(["Your answer", show(result.value)]);
    if (state === "error") rows.push(["Error", result.message]);
    return (
        <details open={state !== "passed" && state !== "not_run"}>
            <summary className="cursor-pointer py-1.5 font-semibold">
                Test {number}: <span className={state === "passed" || state === "not_run" || state === "answered" ? "text-muted" : "text-warn"}>{CASE_TEXT[state]}</span>
            </summary>
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1 pb-2.5 pl-4">
                {rows.map(([label, text], i) => (
                    <div key={i} className="contents">
                        <dt className="text-muted">{label}</dt>
                        <dd className="max-h-24 min-w-0 overflow-y-auto whitespace-pre-wrap font-mono text-[13px] [overflow-wrap:anywhere]">{text}</dd>
                    </div>
                ))}
            </dl>
        </details>
    );
}
