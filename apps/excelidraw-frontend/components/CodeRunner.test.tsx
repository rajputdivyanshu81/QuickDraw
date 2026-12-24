// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { MAX_CODE_FILES, type CodeLanguage } from "@repo/common/code";
import { MAX_RUN_OUTPUT_CHARS, type RunResult } from "@repo/common/run";
import { addFile, listFiles, setLanguage } from "@/lib/code-files";
import type { CodeToRun, RunOptions } from "@/lib/run/runner";
import type { TestReport } from "@/lib/run/types";

const mocks = vi.hoisted(() => ({
    doc: null as unknown as Y.Doc,
    run: vi.fn(), test: vi.fn(), dispose: vi.fn(), createRunner: vi.fn(),
    starterFile: vi.fn((_: string, language: string) => ({ name: `Two.${language}`, text: `starter ${language}` }))
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));
vi.mock("@/config", () => ({ HTTP_BACKEND: "http://api" }));
vi.mock("@/lib/run/runner", () => ({ createRunner: mocks.createRunner, starterFile: mocks.starterFile }));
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
        destroy() { this.awareness.destroy(); }
    }
}));

import { CodeEditor } from "./CodeEditor";
import { createInterviewsApi, InterviewApiError } from "@/lib/interviews-api";

let root: Root, box: HTMLElement;
type Props = React.ComponentProps<typeof CodeEditor>;
const show = (props: Partial<Props> = {}) => act(async () => root.render(
    <CodeEditor roomId="1" socket={null} userName="Me" run={{ problemId: "two-sum" }} {...props} />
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
    expect(button("Run tests")!.disabled).toBe(true);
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

it("lists the tests, with the failed ones open", async () => {
    await add("python", "a.py", "one");
    await show();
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
    await press("Run tests");
    expect(mocks.test.mock.calls[0]!.slice(0, 2)).toEqual([{ language: "python", name: "a.py", code: "one" }, "two-sum"]);
    expect(panel()!.querySelector("h3")!.textContent).toBe("1 of 5 tests passed");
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
    await press("Run tests");
    expect(panel()!.querySelector("h3")!.textContent).toBe("Did not compile");
    expect(panel()!.textContent).toContain("line 2");
    expect(panel()!.textContent).not.toContain("tests passed");
});

it("cannot run pseudocode, and says why", async () => {
    await add("text", "plan.txt", "sort it");
    await show();
    expect(button("Run")!.disabled).toBe(true);
    expect(button("Run tests")!.disabled).toBe(true);
    expect(document.getElementById(button("Run")!.getAttribute("aria-describedby")!)!.textContent).toContain("Pseudocode cannot be run");
    await act(async () => setLanguage(mocks.doc, listFiles(mocks.doc)[0]!.id, "cpp"));
    expect(button("Run")!.disabled).toBe(false);
    expect(box.textContent).toContain("Java and C++ code is sent to Wandbox");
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

it("starter code adds a file and changes no other", async () => {
    await show();
    await press("Starter code");
    expect(files()).toEqual([["Two.java", "java", "starter java"]]);
    await add("python", "a.py", "mine");
    await press("a.py");
    await press("Starter code");
    expect(files()).toEqual([["Two.java", "java", "starter java"], ["a.py", "python", "mine"], ["Two.python", "python", "starter python"]]);
    expect(button("Two.python")!.getAttribute("aria-pressed")).toBe("true");

    await show({ readOnly: true });
    expect(button("Starter code")!.disabled).toBe(true);
    await show({ run: { problemId: null } });
    expect([button("Starter code"), button("Run tests")]).toEqual([undefined, undefined]);
    expect(button("Run")).toBeDefined();
});

it("starter code keeps the limit on files", async () => {
    for (let i = 0; i < MAX_CODE_FILES; i++) await add("python", `${i}.py`, "x");
    await show();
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
