// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { CODE_LANGUAGE_INFO, MAX_CODE_CHARS, MAX_CODE_FILES, type CodeLanguage } from "@repo/common/code";
import { MAX_RUN_OUTPUT_CHARS, type RunResult } from "@repo/common/run";
import { addFile, listFiles, setLanguage } from "@/lib/code-files";
import type { CodeToRun, RunOptions } from "@/lib/run/runner";
import type { TestReport } from "@/lib/run/types";

const mocks = vi.hoisted(() => ({
    doc: null as unknown as Y.Doc,
    run: vi.fn(), test: vi.fn(), dispose: vi.fn(), createRunner: vi.fn(),
    starterName: (id: string, language: string) => `${id}.${language}`,
    starterFile: vi.fn((id: string, language: string) => ({ name: `${id}.${language}`, text: `starter ${id} ${language}` }))
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));
vi.mock("@/config", () => ({ HTTP_BACKEND: "http://api" }));
vi.mock("@/lib/run/runner", () => ({ createRunner: mocks.createRunner, starterFile: mocks.starterFile, starterName: mocks.starterName }));
vi.mock("@/lib/code-sync", () => ({
    CodeSync: class {
        doc = mocks.doc;
        awareness = new Awareness(mocks.doc);
        status = "live";
        loaded = true;
        setUserName() { }
        attach() { }
        detach() { }
        flush() { }
        leave() { }
        destroy() { this.awareness.destroy(); }
    }
}));

import { CodeEditor, type PutAnswer } from "./CodeEditor";
import { createInterviewsApi, InterviewApiError } from "@/lib/interviews-api";

let root: Root, box: HTMLElement;
type Props = React.ComponentProps<typeof CodeEditor>;
const show = (props: Partial<Props> = {}) => act(async () => root.render(
    <CodeEditor roomId="1" socket={null} userName="Me" run={{ problemId: null }} {...props} />
));
const add = (language: CodeLanguage, name: string, text: string) => act(async () => { addFile(mocks.doc, language, { name, text }); });
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)!.trim() === name);
const press = (name: string) => act(async () => button(name)!.click());
const status = () => box.querySelector('[aria-label="Run the code"] [role="status"]')!.textContent;
const panel = () => box.querySelector<HTMLElement>("#run-panel");
const files = () => listFiles(mocks.doc).map((f) => [f.name, f.language, f.text.toString()]);

/** A run that is answered by hand. */
function pending<T>(fn: typeof mocks.run) {
    const calls: { args: unknown[]; options: RunOptions; answer: (value: T) => Promise<void>; fail: (e: unknown) => Promise<void> }[] = [];
    fn.mockImplementation((...args: unknown[]) => new Promise<T>((resolve, reject) => {
        calls.push({
            args, options: args[2] as RunOptions,
            answer: (value) => act(async () => resolve(value)),
            fail: (e) => act(async () => reject(e))
        });
    }));
    return calls;
}
const result = (change: Partial<RunResult> = {}): RunResult => ({ outcome: "finished", output: "", errors: "", ...change });

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    HTMLElement.prototype.scrollIntoView = () => { };
    mocks.doc = new Y.Doc();
    mocks.createRunner.mockReturnValue({ run: mocks.run, test: mocks.test, dispose: mocks.dispose });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

it("has no run buttons outside the DSA screen", async () => {
    await add("python", "a.py", "print(1)");
    await show({ run: undefined });
    expect(button("Run")).toBeUndefined();
    expect(box.querySelector('[aria-label="Run the code"]')).toBeNull();
});

it("runs the open file with the input and shows what it printed", async () => {
    await add("python", "a.py", "print(1)");
    await show({ readOnly: true });
    await press("Input and result");
    const field = box.querySelector<HTMLTextAreaElement>("#run-input")!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "3 4");
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const calls = pending<RunResult>(mocks.run);
    await press("Run");
    expect(calls[0]!.args.slice(0, 2)).toEqual([{ language: "python", name: "a.py", code: "print(1)" } satisfies CodeToRun, "3 4"]);
    expect(status()).toBe("a.py: Running a.py...");
    await act(async () => calls[0]!.options.onStage!("loading"));
    expect(status()).toContain("Getting Python ready. This happens once and can take some seconds.");
    await calls[0]!.answer(result({ output: "<b>7</b>" }));
    expect(status()).toBe("a.py: Finished");
    expect(panel()!.querySelector("pre")!.textContent).toBe("<b>7</b>");
    expect(panel()!.textContent).toContain("Only you see this result.");

    await press("Input");
    expect(box.querySelector<HTMLTextAreaElement>("#run-input")!.value).toBe("3 4");
    await press("Close input and result");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button("Input and result"));
});

it("says in words how a run ended", async () => {
    await add("java", "Main.java", "class Main {}");
    await show();
    const endings: [Partial<RunResult>, string, string][] = [
        [{}, "Finished", "Your code printed nothing."],
        [{ outcome: "compile_error", errors: "line 1" }, "Did not compile", "line 1"],
        [{ outcome: "crashed", errors: "boom" }, "Stopped with an error", "boom"],
        [{ outcome: "stopped" }, "Stopped: it took too long or used too much memory", "printed nothing"],
        [{ outcome: "too_much_output", output: "x".repeat(MAX_RUN_OUTPUT_CHARS) }, "Stopped: it printed too much", "Only the first part is shown."],
    ];
    for (const [change, heading, text] of endings) {
        mocks.run.mockResolvedValueOnce(result(change));
        await press("Run");
        expect(panel()!.querySelector("h3")!.textContent).toBe(heading);
        expect(panel()!.textContent).toContain(text);
        if (change.outcome === "compile_error") expect(panel()!.textContent).not.toContain("printed nothing");
    }
});

it("Stop aborts, keeps the focus, and an answer that comes later is ignored", async () => {
    await add("python", "a.py", "one");
    await show();
    const calls = pending<RunResult>(mocks.run);
    const run = button("Run")!;
    run.focus();
    await press("Run");
    expect(run.textContent!.trim()).toBe("Stop");
    const secondClick = () => act(async () => { run.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 })); });
    await secondClick();
    expect(calls[0]!.options.signal.aborted).toBe(false);
    await press("Stop");
    expect(calls[0]!.options.signal.aborted).toBe(true);
    await secondClick();
    expect(calls).toHaveLength(1);
    expect(status()).toBe("a.py: You stopped it");
    expect(document.activeElement).toBe(run);

    await press("Run");
    await calls[0]!.answer(result({ output: "old" }));
    expect(status()).toContain("Running");
    await act(async () => calls[0]!.options.onStage!("loading"));
    expect(status()).toContain("Running");
    await calls[1]!.answer(result({ output: "new" }));
    expect(panel()!.querySelector("pre")!.textContent).toBe("new");
    expect(document.activeElement).toBe(run);
    expect(mocks.createRunner).toHaveBeenCalledTimes(1);
});

it("the result keeps the name of the file it belongs to", async () => {
    await add("python", "a.py", "one");
    await add("python", "b.py", "two");
    await show();
    expect(box.textContent).toContain("Only the open file runs.");
    const calls = pending<RunResult>(mocks.run);
    await press("a.py");
    await press("Run");
    await press("b.py");
    await calls[0]!.answer(result());
    expect(panel()!.textContent).toContain("Run of a.py");
});

const TWO = { run: { problemId: "two-sum" } };
const EXAMPLES = "nums = [4, 9, 1, 6], target = 7\nnums = [5, 3, 5], target = 10";
const type = (text: string) => act(async () => {
    const field = box.querySelector<HTMLTextAreaElement>("#run-input")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
});

it("lists the tests, with the failed ones open", async () => {
    await add("python", "a.py", "one");
    await show(TWO);
    const given = { args: [[4, 9], 7], expected: [2, 3] };
    const report: TestReport = {
        run: result({ outcome: "crashed", output: "debug", errors: "Killed" }),
        cases: [
            { case: given, state: "passed", value: [2, 3] },
            { case: given, state: "wrong", value: [0, 1] },
            { case: given, state: "error", message: "KeyError: 7" },
            { case: given, state: "timeout" },
            { case: given, state: "not_run" },
        ]
    };
    mocks.test.mockResolvedValue(report);
    await press("Submit");
    expect(mocks.test.mock.calls[0]!.slice(0, 3)).toEqual([{ language: "python", name: "two-sum.python", code: "starter two-sum python" }, "two-sum", null]);
    expect(panel()!.querySelector("h3")!.textContent).toBe("Not accepted: 1 of 5 tests passed");
    const tests = [...panel()!.querySelectorAll("details")];
    expect(tests.map((t) => [t.open, t.querySelector("summary")!.textContent])).toEqual([
        [false, "Test 1: Passed"],
        [true, "Test 2: Wrong answer"],
        [true, "Test 3: Stopped with an error"],
        [true, "Test 4: Took too long"],
        [false, "Test 5: Not run, because the program ended before it"],
    ]);
    expect([...tests[1]!.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["nums = [4, 9]", "target = 7", "[2, 3]", "[0, 1]"]);
    expect(tests[2]!.textContent).toContain("KeyError: 7");
    expect([...panel()!.querySelectorAll("pre")].map((p) => p.textContent)).toEqual(["Killed", "debug"]);

    mocks.test.mockResolvedValue({ run: result({ outcome: "compile_error", errors: "line 2" }), cases: [] } satisfies TestReport);
    await press("Submit");
    expect(panel()!.querySelector("h3")!.textContent).toBe("Did not compile");
    expect(panel()!.textContent).toContain("line 2");
    expect(panel()!.textContent).not.toContain("tests passed");
});

it("Run tries the examples or the person's own test cases", async () => {
    await show(TWO);
    await press("Test cases and result");
    const field = () => box.querySelector<HTMLTextAreaElement>("#run-input")!;
    expect(field().value).toBe(EXAMPLES);
    expect(button("Put the examples back")).toBeUndefined();
    mocks.test.mockResolvedValueOnce({ run: result(), cases: [{ case: { args: [[1], 2], expected: [0, 1] }, state: "passed", value: [0, 1] }] } satisfies TestReport);
    await press("Run");
    expect(mocks.test.mock.calls[0]!.slice(1, 3)).toEqual(["two-sum", EXAMPLES]);
    expect(mocks.run).not.toHaveBeenCalled();
    expect(panel()!.querySelector("h3")!.textContent).toBe("1 of 1 tests passed");

    await press("Test cases");
    await type("nums = [1, 2], target = 3");
    mocks.test.mockResolvedValueOnce({ run: result(), cases: [{ case: { args: [[1, 2], 3] }, state: "answered", value: [0, 1] }] } satisfies TestReport);
    await press("Run");
    expect(mocks.test.mock.calls[1]![2]).toBe("nums = [1, 2], target = 3");
    expect(panel()!.querySelector("h3")!.textContent).toBe("Finished");
    expect(panel()!.querySelector("details")!.textContent).toBe("Test 1: Your answerInputnums = [1, 2]Inputtarget = 3Your answer[0, 1]");
    expect(panel()!.textContent).not.toContain("Expected");

    // Another problem has its own cases, and these are still there afterwards
    await press("Test cases");
    await show({ run: { problemId: "coin-change" } });
    expect(field().value).toContain("coins = ");
    await show(TWO);
    expect(field().value).toBe("nums = [1, 2], target = 3");
    await press("Put the examples back");
    expect(field().value).toBe(EXAMPLES);
});

it("says Accepted only when every test passed", async () => {
    await show(TWO);
    const passed = { case: { args: [[1], 2], expected: [0, 1] }, state: "passed" as const, value: [0, 1] };
    mocks.test.mockResolvedValue({ run: result(), cases: [passed, passed] } satisfies TestReport);
    await press("Submit");
    expect(panel()!.querySelector("h3")!.textContent).toBe("Accepted: 2 of 2 tests passed");
});

it("cannot run pseudocode, and says why", async () => {
    await add("text", "plan.txt", "sort it");
    await show();
    expect(button("Run")!.disabled).toBe(true);
    expect(document.getElementById(button("Run")!.getAttribute("aria-describedby")!)!.textContent).toContain("Pseudocode cannot be run");
    await act(async () => setLanguage(mocks.doc, listFiles(mocks.doc)[0]!.id, "cpp"));
    expect(button("Run")!.disabled).toBe(false);
    expect(box.textContent).toContain("Java and C++ code is sent to an outside service");
});

it("shows the reason from the server", async () => {
    await add("cpp", "a.cpp", "int main() {}");
    await show();
    mocks.run.mockRejectedValue(new InterviewApiError(429, "You ran code too often. Wait a minute."));
    await press("Run");
    expect(panel()!.textContent).toContain("You ran code too often. Wait a minute.");
    expect(status()).toContain("You ran code too often.");
    expect(button("Run")).toBeDefined();
});

it("shows what the runner says, but no technical errors", async () => {
    await add("python", "a.py", "one");
    await show();
    mocks.run.mockRejectedValueOnce(new Error("Python could not be loaded."));
    await press("Run");
    expect(panel()!.textContent).toContain("Python could not be loaded.");
    mocks.run.mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"));
    await press("Run");
    expect(panel()!.textContent).not.toContain("dynamically");
    expect(panel()!.textContent).toContain("The code could not be started.");
});

it("does not start an empty file", async () => {
    await add("java", "a.java", " \n");
    await show();
    await press("Run");
    expect(mocks.run).not.toHaveBeenCalled();
    expect(panel()!.textContent).toContain("This file is empty.");
});

it("choosing a problem brings its starter code, and takes away one that nobody wrote in", async () => {
    await show(TWO);
    expect(files()).toEqual([["two-sum.java", "java", "starter two-sum java"]]);
    await show({ run: { problemId: "coin-change" } });
    expect(files()).toEqual([["coin-change.java", "java", "starter coin-change java"]]);

    await act(async () => listFiles(mocks.doc)[0]!.text.insert(0, "mine "));
    await show(TWO);
    expect(files().map(([name]) => name)).toEqual(["coin-change.java", "two-sum.java"]);
    // It is there already
    await show({ run: { problemId: "coin-change" } });
    expect(files().map(([name]) => name)).toEqual(["coin-change.java", "two-sum.java"]);
    expect(button("coin-change.java")!.getAttribute("aria-pressed")).toBe("true");
});

it("the untouched file of a new room makes place for the starter code", async () => {
    addFile(mocks.doc, "java");
    await show();
    expect(files()).toHaveLength(1);
    await show(TWO);
    expect(files().map(([name]) => name)).toEqual(["two-sum.java"]);
});

it("another language brings the starter code of that language, but never replaces written code", async () => {
    await show(TWO);
    const choose = (language: CodeLanguage) => act(async () => {
        const menu = box.querySelector<HTMLSelectElement>('select[aria-label="Language"]')!;
        menu.value = language;
        menu.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await choose("python");
    expect(files()).toEqual([["two-sum.python", "python", "starter two-sum python"]]);
    await act(async () => listFiles(mocks.doc)[0]!.text.insert(0, "mine "));
    await choose("cpp");
    expect(files()).toHaveLength(1);
    expect(files()[0]!.slice(1)).toEqual(["cpp", "mine starter two-sum python"]);
});

it("the Starter code button adds a file and changes no other", async () => {
    await show(TWO);
    await act(async () => listFiles(mocks.doc)[0]!.text.insert(0, "mine "));
    await press("Starter code");
    expect(files().map((f) => f[2])).toEqual(["mine starter two-sum java", "starter two-sum java"]);

    await show({ ...TWO, readOnly: true });
    expect(button("Starter code")!.disabled).toBe(true);
    await show({ run: { problemId: null } });
    expect([button("Starter code"), button("Submit")]).toEqual([undefined, undefined]);
    expect(button("Run")).toBeDefined();
});

it("adds nothing for somebody who may only read", async () => {
    await show({ ...TWO, readOnly: true });
    expect(files()).toEqual([]);
});

it("starter code keeps the limit on files", async () => {
    for (let i = 0; i < MAX_CODE_FILES; i++) await add("python", `${i}.py`, "x");
    await show(TWO);
    await press("Starter code");
    expect(files()).toHaveLength(MAX_CODE_FILES);
    expect(box.querySelector('[role="alert"]')!.textContent).toBe(`A room can have ${MAX_CODE_FILES} files.`);
});

it("Ctrl+Enter runs once and leaves the code alone", async () => {
    await add("python", "a.py", "one");
    await show();
    const calls = pending<RunResult>(mocks.run);
    const code = EditorView.findFromDOM(box.querySelector<HTMLElement>(".cm-editor")!)!.contentDOM;
    const key = () => act(async () => { code.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    await key();
    await key();
    expect(calls).toHaveLength(1);
    expect(files()[0]![2]).toBe("one");
});

it("leaving the screen stops the run but keeps the editor, leaving the room clears up", async () => {
    await add("python", "a.py", "one");
    await show();
    const calls = pending<RunResult>(mocks.run);
    const editor = box.querySelector(".cm-editor");
    await press("Run");
    await show({ run: undefined });
    expect(calls[0]!.options.signal.aborted).toBe(true);
    await show();
    expect(box.querySelector(".cm-editor")).toBe(editor);
    expect(status()).toBe("a.py: You stopped it");
    await press("Run");
    await act(async () => root.render(null));
    expect(calls[1]!.options.signal.aborted).toBe(true);
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
});

it("runCode sends the code, and an abort is not reported as a lost connection", async () => {
    const body = { language: "java", code: "x", input: "" } as const;
    const send = vi.fn(async (_url: string, init: RequestInit) => {
        if (send.mock.calls.length === 1) return new Response(JSON.stringify(result({ output: "1" })));
        if (send.mock.calls.length === 2) return new Response(JSON.stringify({ message: "Running Java is off" }), { status: 501 });
        return new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("cut"))));
    });
    const api = createInterviewsApi({ baseUrl: "http://api", getToken: async () => "jwt", fetch: send as unknown as typeof fetch });
    expect(await api.runCode(body)).toEqual(result({ output: "1" }));
    expect([send.mock.calls[0]![0], send.mock.calls[0]![1].method, JSON.parse(send.mock.calls[0]![1].body as string)]).toEqual(["http://api/code/run", "POST", body]);
    await expect(api.runCode(body)).rejects.toThrow("Running Java is off");

    const stop = new AbortController();
    const answer = api.runCode(body, stop.signal);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    stop.abort();
    await expect(answer).rejects.toMatchObject({ name: "AbortError" });
    expect(send.mock.calls[2]![1].signal!.aborted).toBe(true);
    await expect(api.runCode(body, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
});

it("saves what Submit said with the code, and nothing after Run", async () => {
    await add("python", "a.py", "code");
    const onSubmitted = vi.fn(async () => true);
    await show({ run: { problemId: "two-sum", onSubmitted } });
    const cases = pending<TestReport>(mocks.test);
    const one = { args: [[1, 2], 3], expected: [0, 1] };
    const passed = { state: "passed", case: one, value: [0, 1] }, wrong = { state: "wrong", case: one, value: [1, 1] };
    const give = async (name: string, report: unknown) => { await press(name); await cases.at(-1)!.answer(report as TestReport); };

    await give("Run", { run: result(), cases: [passed] });
    expect(onSubmitted).not.toHaveBeenCalled();
    await give("Submit", { run: result(), cases: [passed, wrong] });
    await give("Submit", { run: result({ outcome: "compile_error" }), cases: [] });
    await give("Submit", { run: result(), cases: [passed, passed] });
    expect(onSubmitted.mock.calls).toEqual([[1, 2], [0, 0], [2, 2]].map(([passed, total], i) =>
        ["two-sum", { solved: i === 2, language: "python", submission: { code: "starter two-sum python", passed, total } }]));
    expect(panel()!.textContent).not.toContain("could not be saved");

    // The service was down, or they stopped it: that says nothing about the answer
    await press("Submit");
    await cases.at(-1)!.fail(new Error("down"));
    await press("Submit");
    await press("Stop");
    expect(onSubmitted).toHaveBeenCalledTimes(3);
});

it("a failed save leaves the result alone and says so", async () => {
    await add("python", "a.py", "code");
    await show({ run: { problemId: "two-sum", onSubmitted: async () => false } });
    const cases = pending<TestReport>(mocks.test);
    await press("Submit");
    await cases[0]!.answer({ run: result(), cases: [{ state: "passed", case: { args: [[1, 2], 3], expected: [0, 1] }, value: [0, 1] }] } as TestReport);
    expect(panel()!.textContent).toContain("Accepted: 1 of 1 tests passed");
    expect(panel()!.textContent).toContain("could not be saved");
    expect(button("Submit")!.disabled).toBe(false);
});

it("tells about every run that came to its end, but not about one that was stopped or could not run", async () => {
    await add("python", "a.py", "code");
    const onResult = vi.fn();
    await show({ run: { problemId: "two-sum", onResult } });
    const cases = pending<TestReport>(mocks.test);
    const wrong: TestReport = { run: result(), cases: [{ state: "wrong", case: { args: [[1, 2], 3], expected: [0, 1] }, value: [1, 1] }] };
    for (const [name, kind] of [["Run", "run"], ["Submit", "test"]] as const) {
        await press(name);
        // The code that ran, not the one in the editor when the result comes
        const code = listFiles(mocks.doc).find((f) => f.name === "two-sum.python")!.text;
        const ran = code.toString();
        await act(async () => code.insert(0, "x"));
        await cases.at(-1)!.answer(wrong);
        expect(onResult).toHaveBeenLastCalledWith({ kind, problemId: "two-sum", name: "two-sum.python", code: ran, end: { type: "report", report: wrong } });
    }

    await press("Run");
    await cases.at(-1)!.fail(new InterviewApiError(502, "The service did not answer."));
    await press("Run");
    await press("Stop");
    await cases.at(-1)!.answer(wrong);
    expect(onResult).toHaveBeenCalledTimes(2);

    // A program of its own, without tests
    await show({ run: { problemId: null, onResult } });
    mocks.run.mockResolvedValue(result({ outcome: "crashed" }));
    await press("Run");
    expect(onResult.mock.lastCall![0]).toMatchObject({ kind: "run", problemId: null, end: { type: "result", result: { outcome: "crashed" } } });
});

/** Files made in the same millisecond have no fixed order. */
const texts = () => files().map((f) => f[2]!).sort();
const PRACTICE = { run: { problemId: "two-sum", isPractice: true } };
const languageMenu = () => box.querySelector<HTMLSelectElement>('select[aria-label="Language"]')!;
const chooseLanguage = (language: CodeLanguage) => act(async () => {
    languageMenu().value = language;
    languageMenu().dispatchEvent(new Event("change", { bubbles: true }));
});

it("practice has one file for each language, and remembers the language", async () => {
    localStorage.clear();
    addFile(mocks.doc, "java");
    await show(PRACTICE);
    expect(files()).toEqual([["two-sum.java", "java", "starter two-sum java"]]);
    expect([...languageMenu().options].map((o) => o.value)).toEqual(["java", "python", "cpp", "typescript"]);
    expect(box.querySelector('select[aria-label="New file"]')).toBeNull();
    expect([button("Rename file"), button("Delete file"), button("two-sum.java")]).toEqual([undefined, undefined, undefined]);
    expect(box.querySelector("#run-input")).not.toBeNull();
    expect(box.textContent).not.toMatch(/room|Only you see|Only the open file/);

    await act(async () => listFiles(mocks.doc)[0]!.text.insert(0, "mine "));
    await chooseLanguage("python");
    expect(texts()).toEqual(["mine starter two-sum java", "starter two-sum python"]);
    await act(async () => listFiles(mocks.doc).find((f) => f.language === "python")!.text.insert(0, "also mine "));
    await chooseLanguage("java");
    expect(texts()).toEqual(["also mine starter two-sum python", "mine starter two-sum java"]);

    await chooseLanguage("python");
    await act(async () => root.render(null));
    await show(PRACTICE);
    expect(languageMenu().value).toBe("python");
    expect(files()).toHaveLength(2);
});

const shownCode = () => EditorView.findFromDOM(box.querySelector<HTMLElement>(".cm-editor")!)!;
/** Shows the practice editor, and gives the way to put an answer in. */
async function practise() {
    localStorage.clear();
    const onCanPut = vi.fn<(put: PutAnswer | null) => void>();
    await show({ ...PRACTICE, onCanPut });
    return {
        onCanPut,
        async put(language: Parameters<PutAnswer>[0]["language"], code: string) {
            let problem: string | null = "";
            await act(async () => { problem = await onCanPut.mock.lastCall![0]!({ language, code }); });
            return problem;
        }
    };
}

it("an earlier answer replaces only the code in its own language, and undo brings that back", async () => {
    const { put } = await practise();
    await chooseLanguage("python");
    await act(async () => shownCode().dispatch({ changes: { from: 0, insert: "mine " }, userEvent: "input.type" }));
    expect(await put("java", "old java")).toBeNull();
    expect([shownCode().state.doc.toString(), languageMenu().value]).toEqual(["old java", "java"]);
    expect(texts()).toEqual(["mine starter two-sum python", "old java"]);

    expect(await put("python", "old python")).toBeNull();
    expect(texts()).toEqual(["old java", "old python"]);
    const undo = () => act(async () => { shownCode().contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true })); });
    await undo();
    // Only the replacement, although the typing was just before it
    expect(shownCode().state.doc.toString()).toBe("mine starter two-sum python");
    await undo();
    expect(texts()).toEqual(["old java", "starter two-sum python"]);
});

it.each([["empty", ""], ["the same as a plain file", CODE_LANGUAGE_INFO.java.starter]])("the editor stays when the code is %s, also after opening the page again", async (_, code) => {
    await practise();
    await act(async () => shownCode().dispatch({ changes: { from: 0, to: shownCode().state.doc.length, insert: code } }));
    const stays = () => {
        expect(shownCode().state.doc.toString()).toBe(code);
        expect(languageMenu().value).toBe("java");
        expect(files()).toEqual([["two-sum.java", "java", code]]);
    };
    await press("Run");
    stays();
    await act(async () => root.render(null));
    await show(PRACTICE);
    stays();
});

it("an earlier answer that does not fit changes nothing and says why", async () => {
    await add("python", "two-sum.python", "x".repeat(MAX_CODE_CHARS - 30));
    const { put } = await practise();
    expect(await put("java", "y".repeat(40))).toContain("too long");
    expect(files()).toEqual([["two-sum.python", "python", "x".repeat(MAX_CODE_CHARS - 30)]]);
    // The code that goes away makes room
    expect(await put("python", "y".repeat(40))).toBeNull();
    expect(files()).toEqual([["two-sum.python", "python", "y".repeat(40)]]);
});

it("no answer can be put in while nobody can edit", async () => {
    const { onCanPut } = await practise();
    expect(onCanPut).toHaveBeenLastCalledWith(expect.any(Function));
    await show({ ...PRACTICE, onCanPut, readOnly: true });
    expect(onCanPut).toHaveBeenLastCalledWith(null);
});

it("practice opens the code from an older board, whatever the file is called", async () => {
    localStorage.clear();
    await add("cpp", "my work.cpp", "old");
    await show(PRACTICE);
    expect(files()).toEqual([["my work.cpp", "cpp", "old"]]);
    expect(languageMenu().value).toBe("cpp");
});

it.each([0, 1])("of two files with one name, practice opens the one somebody wrote in: %i", async (written) => {
    localStorage.clear();
    // As after two windows that opened a new problem at once. The name must be set later, because addFile gives a free one.
    const ids = [0, 1].map((i) => addFile(mocks.doc, "java", { name: `${i}.java`, text: i === written ? "mine" : "starter two-sum java" }));
    ids.forEach((id, i) => {
        const file = mocks.doc.getMap<Y.Map<unknown>>("files").get(id)!;
        file.set("name", "two-sum.java");
        file.set("createdAt", i + 1);
    });
    await show(PRACTICE);
    expect(shownCode().state.doc.toString()).toBe("mine");
    expect(files()).toHaveLength(2);
});

it("practice never opens the code of another problem from an older board", async () => {
    localStorage.clear();
    await add("java", "coin-change.java", "coins");
    await add("java", "two-sum.java", "sum");
    await add("python", "three-sum.python", "three");
    await show(PRACTICE);
    const open = () => EditorView.findFromDOM(box.querySelector<HTMLElement>(".cm-editor")!)!.state.doc.toString();
    expect(open()).toBe("sum");
    await chooseLanguage("python");
    expect(open()).toBe("starter two-sum python");
    await chooseLanguage("java");
    expect(open()).toBe("sum");
    expect(texts()).toEqual(expect.arrayContaining(["coins", "sum", "three"]));
});

it("Start again asks first, then every language is fresh", async () => {
    localStorage.clear();
    await add("java", "two-sum.java", "old");
    await add("python", "two-sum.python", "old too");
    const onFileChange = vi.fn();
    await show({ ...PRACTICE, onFileChange });
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await press("Start again");
    expect(texts()).toEqual(["old", "old too"]);
    await press("Start again");
    expect(files()).toEqual([["two-sum.java", "java", "starter two-sum java"]]);
    // The hints see from this that it is a new beginning, and not only other code. The other file can be open for a moment before.
    expect(onFileChange.mock.calls.map(([file]) => file?.text).slice(-3)).toEqual(["old", undefined, "starter two-sum java"]);
    expect(ask).toHaveBeenCalledTimes(2);
    ask.mockRestore();
});
