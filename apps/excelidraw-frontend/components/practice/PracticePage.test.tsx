// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HINT_LIMITS, type DsaHintRequest } from "@repo/common/ai";
import { topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

const api = vi.hoisted(() => ({ openPractice: vi.fn(), dsaProgress: vi.fn(), saveDsaProgress: vi.fn(), dsaSubmissions: vi.fn(), dsaSubmission: vi.fn(), dsaHint: vi.fn() }));
/** What the page gives to the parts that load later. */
const given = vi.hoisted(() => ({ editor: null as any }));
const useRoomSocket = vi.hoisted(() => vi.fn());
const wakeBackends = vi.hoisted(() => vi.fn());
const sound = vi.hoisted(() => ({ playHintSound: vi.fn(), unlockHintSound: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: "me" }) }));
vi.mock("./hint-sound", async (original) => ({ ...await original<typeof import("./hint-sound")>(), ...sound }));
vi.mock("next/dynamic", () => ({ default: () => (props: any) => { if (props.run) given.editor = props; return <div data-testid="part" />; } }));
vi.mock("@/hooks/useInterviews", async () => {
    const { useCallback, useEffect, useState } = await import("react");
    return {
        useInterviewsApi: () => api,
        useLoad: (load: () => Promise<unknown>) => {
            const [state, setState] = useState<{ data: unknown; error: unknown }>({ data: null, error: null });
            const reload = useCallback(() => load().then((data) => setState({ data, error: null }), (error) => setState({ data: null, error })), [load]);
            useEffect(() => { void reload(); }, [reload]);
            return { ...state, reload };
        },
    };
});
vi.mock("@/hooks/useRoomSocket", () => ({ useRoomSocket }));
vi.mock("@/lib/wake-backends", async (original) => ({ ...await original<typeof import("@/lib/wake-backends")>(), wakeBackends }));
vi.mock("../ThemeToggle", () => ({ ThemeToggle: () => null }));

import ProblemPage, { generateMetadata } from "@/app/problems/[problemId]/page";
import { problemForHint } from "@/hooks/useHints";
import { InterviewApiError } from "@/lib/interviews-api";
import type { FinishedRun } from "@/lib/run/result-text";
import type { CaseResult } from "@/lib/run/types";
import { ASLEEP_AFTER_MS, WAKING_TEXT } from "@/lib/wake-backends";
import { PracticePage } from "./PracticePage";
import { QUIET_MS, READ_MS } from "./stuck";

let root: Root, box: HTMLElement;
const open = (problemId: string) => act(async () => root.render(<PracticePage key={problemId} problemId={problemId} />));
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
const press = (name: string) => act(async () => button(name).click());
const setWide = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() { }, removeEventListener() { } }));
const parts = () => box.querySelectorAll('[data-testid="part"]').length;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    HTMLElement.prototype.scrollTo = () => { };
    setWide(true);
    localStorage.clear();
    api.openPractice.mockResolvedValue({ roomId: 5 });
    api.dsaProgress.mockResolvedValue({ progress: [] });
    useRoomSocket.mockReturnValue({ error: null, finished: false, socket: {}, status: "live", token: "jwt", everLive: true, server: null });
    wakeBackends.mockReturnValue({ http: Promise.resolve(true), ws: Promise.resolve(true) });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

it("shows the problem without its topic, and the ones before and after it in the list", async () => {
    const at = 3, { id, title } = DSA_PROBLEMS[at]!;
    await open(id);
    expect(box.querySelector("h1")!.textContent).toBe(title);
    expect(box.textContent).not.toContain(topicOf(id));
    const link = (name: string) => box.querySelector(`a[aria-label^="${name}"]`)?.getAttribute("href");
    expect([link("Previous"), link("Next")]).toEqual([at - 1, at + 1].map((i) => `/problems/${DSA_PROBLEMS[i]!.id}`));
    expect(useRoomSocket).toHaveBeenCalledWith("5");

    await open(DSA_PROBLEMS[0]!.id);
    expect([link("Previous"), !!link("Next")]).toEqual([undefined, true]);
    await open(DSA_PROBLEMS.at(-1)!.id);
    expect([!!link("Previous"), link("Next")]).toEqual([true, undefined]);
});

it("an unknown problem is a page that does not exist", async () => {
    const props = (problemId: string) => ({ params: Promise.resolve({ problemId }) });
    expect(await generateMetadata(props("two-sum"))).toEqual({ title: "Two Sum | QuickDraw" });
    for (const page of [ProblemPage, generateMetadata]) await expect(page(props("toString"))).rejects.toMatchObject({ digest: expect.stringContaining("404") });
});

it("the scratchpad comes when somebody asks for it", async () => {
    await open("two-sum");
    const button = [...box.querySelectorAll("button")].find((b) => b.textContent === "Scratchpad")!;
    expect(parts()).toBe(1);
    await act(async () => button.click());
    expect([parts(), button.getAttribute("aria-pressed")]).toEqual([2, "true"]);
    await act(async () => button.click());
    expect(parts()).toBe(1);
});

it("without the server the problem can still be read", async () => {
    api.openPractice.mockRejectedValue(new Error("down"));
    await open("two-sum");
    expect(box.querySelector("h1")!.textContent).toBe("Two Sum");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Your code could not be loaded. You can still read the problem.");
    expect(parts()).toBe(0);
});

it("says that the code waits for a server that was asleep", async () => {
    vi.useFakeTimers();
    try {
        let wake = (_: boolean) => { }, answer = (_: unknown) => { };
        wakeBackends.mockReturnValue({ http: new Promise<boolean>((done) => { wake = done; }), ws: Promise.resolve(true) });
        api.openPractice.mockReturnValue(new Promise((done) => { answer = done; }));
        await open("two-sum");
        expect(box.textContent).toContain("Loading your code...");
        await act(async () => vi.advanceTimersByTime(ASLEEP_AFTER_MS));
        expect(box.textContent).toContain(WAKING_TEXT);

        // Now the drawing server is the one that is still starting
        useRoomSocket.mockReturnValue({ error: null, finished: false, socket: {}, status: "connecting", token: "jwt", everLive: false, server: "waking" });
        await act(async () => { wake(true); answer({ roomId: 5 }); });
        expect(box.textContent).toContain(WAKING_TEXT);
        expect(parts()).toBe(0);
    } finally {
        vi.useRealTimers();
    }
});

const ROW = { id: "a", language: "python", passed: 7, total: 7, accepted: true, createdAt: "2026-12-25T10:00:00.000Z" };

it("a Submit is saved with its code, marks the problem, and shows up in the submissions", async () => {
    api.dsaSubmissions.mockResolvedValueOnce({ submissions: [] }).mockResolvedValue({ submissions: [ROW] });
    api.saveDsaProgress.mockResolvedValue({ progress: { problemId: "two-sum", triedAt: "x", solvedAt: "x", language: "python", roomId: 5 } });
    await open("two-sum");
    expect(api.dsaSubmissions).not.toHaveBeenCalled();
    await press("Submissions");
    expect(box.textContent).toContain("Nothing submitted yet.");

    await act(async () => { await given.editor.run.onSubmitted("two-sum", { solved: true, language: "python", submission: { code: "mine", passed: 7, total: 7 } }); });
    expect(api.saveDsaProgress).toHaveBeenCalledWith("two-sum", { room: "5", result: expect.objectContaining({ solved: true, submission: expect.objectContaining({ code: "mine", passed: 7, total: 7 }) }) });
    expect(box.querySelector('nav [role="status"]')!.textContent).toBe("✓ Solved");
    expect(box.textContent).toContain("Accepted, 7 of 7 tests");
});

it("an old answer can be used once the code can be edited, and a phone then shows the code", async () => {
    setWide(false);
    api.dsaSubmissions.mockResolvedValue({ submissions: [ROW] });
    api.dsaSubmission.mockResolvedValue({ submission: { ...ROW, code: "old" } });
    await open("two-sum");
    await press("Submissions");
    await act(async () => box.querySelector<HTMLElement>("li button")!.click());
    expect(button("Use this code")).toBeUndefined();

    const put = vi.fn().mockResolvedValueOnce("It is too long.").mockResolvedValueOnce(null);
    await act(async () => given.editor.onCanPut(put));
    for (const [message, shown] of [["It is too long.", "Submissions"], ["It is in the editor now.", "Code"]] as const) {
        await press("Use this code");
        await press("Replace it");
        expect(box.textContent).toContain(message);
        expect(button(shown).getAttribute("aria-pressed")).toBe("true");
    }
    expect(put).toHaveBeenLastCalledWith({ language: "python", code: "old" });
});

it("the timer runs in the top bar, and its message shows once on the page", async () => {
    await open("two-sum");
    await press("Timer");
    await press("20 min");
    expect(box.querySelector('nav [role="timer"]')!.textContent).toBe("20:00");
    localStorage.setItem("practice-timer", JSON.stringify({ ...JSON.parse(localStorage.getItem("practice-timer")!), endsAt: Date.now() - 1000, rang: true }));
    await open("three-sum");
    expect(box.querySelectorAll('#room-notices [role="alert"]')).toHaveLength(1);
    expect(box.querySelector("#room-notices")!.textContent).toContain("Your 20 minutes are up.");
});

describe("AI hints", () => {
    const AI = { provider: "groq", apiKey: "gsk_my-own-key", model: "m" };
    const addKey = () => {
        localStorage.setItem("quickdraw:ai:me", JSON.stringify({ active: "groq", saved: { groq: AI } }));
        window.dispatchEvent(new Event("storage"));
    };
    const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const code = (text: string, name = "two-sum.py") => act(async () => given.editor.onFileChange({ name, language: "python", text }));
    const CASE = { args: [[4, 9], 7], expected: [2, 3] };
    const run = (state: "passed" | "wrong", kind: FinishedRun["kind"] = "run") => act(async () => given.editor.run.onResult({
        kind, problemId: "two-sum", name: "two-sum.py", code: "mine",
        end: { type: "report", report: { run: { outcome: "finished", output: "", errors: "" }, cases: [{ case: CASE, state, value: state === "passed" ? [2, 3] : [0, 1] } as CaseResult] } }
    } satisfies FinishedRun));

    /** Requests that are answered by hand. */
    let sent: { request: DsaHintRequest; ai: unknown; signal: AbortSignal; answer: (hint: string) => Promise<void>; fail: (e: unknown) => Promise<void> }[];
    /** The hints are on, the code is there, and the person reads the problem. */
    async function practise() {
        addKey();
        await open("two-sum");
        await code("mine");
        await press("AI hints");
        await press("Problem");
    }
    const log = () => box.querySelector('[role="log"]');
    const isInView = () => !!log() && !log()!.closest(".hidden");
    const notice = () => box.querySelector("#room-notices")!;
    const pressed = (name: string) => button(name)?.getAttribute("aria-pressed");
    const field = () => box.querySelector<HTMLInputElement>('input[aria-label="Write back"]')!;
    const say = async (text: string) => {
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), text);
            field().dispatchEvent(new Event("input", { bubbles: true }));
        });
        await press("Ask");
    };

    beforeEach(() => {
        vi.useFakeTimers();
        sent = [];
        api.dsaHint.mockReset().mockImplementation((request, ai, signal) => new Promise((resolve, reject) => {
            sent.push({
                request, ai, signal,
                answer: (hint) => act(async () => resolve({ hint })),
                fail: (e) => act(async () => reject(e))
            });
        }));
    });
    afterEach(() => { vi.useRealTimers(); });

    it("are off at first, and stay on for the next problems until somebody turns them off", async () => {
        addKey();
        await open("two-sum");
        expect([pressed("AI hints"), button("Hints"), log()]).toEqual(["false", undefined, null]);
        await press("AI hints");
        expect([pressed("AI hints"), pressed("Hints"), isInView()]).toEqual(["true", "true", true]);
        expect(log()!.textContent).toContain("When you seem to be stuck, a hint comes here by itself");
        expect(sound.unlockHintSound).toHaveBeenCalled();

        await open("three-sum");
        expect([pressed("AI hints"), pressed("Problem"), pressed("Hints"), isInView()]).toEqual(["true", "true", "false", false]);
        await code("mine", "three-sum.py");
        await press("Hints");
        await press("AI hints");
        expect([pressed("AI hints"), pressed("Problem"), button("Hints"), log()]).toEqual(["false", "true", undefined, null]);
        await wait(QUIET_MS);
        expect(sent).toHaveLength(0);
    });

    it("lead to the AI settings without a key, and work as soon as there is one", async () => {
        await open("two-sum");
        await code("mine");
        await press("AI hints");
        expect(box.querySelector("form p")!.textContent).toBe("The hints use your own AI key. Add your AI key");
        expect(box.querySelector("form a")!.getAttribute("href")).toBe("/settings");
        expect([button("Give me a hint").disabled, field().disabled]).toEqual([true, true]);
        await wait(QUIET_MS);
        expect(sent).toHaveLength(0);

        await act(async () => addKey());
        expect([button("Give me a hint").disabled, field().disabled]).toEqual([false, false]);
        await wait(QUIET_MS);
        expect(sent).toHaveLength(1);
    });

    it("cannot be asked for before the code is there", async () => {
        addKey();
        await open("two-sum");
        await press("AI hints");
        expect([button("Give me a hint").disabled, field().disabled]).toEqual([true, true]);
        await wait(QUIET_MS);
        expect(sent).toHaveLength(0);
    });

    it("come when somebody asks, with everything the AI needs, and also when they went on writing meanwhile", async () => {
        await practise();
        await press("Hints");
        const ask = button("Give me a hint");
        ask.focus();
        await press("Give me a hint");
        expect(sent[0]!.request).toEqual({ reason: "asked", problem: problemForHint("two-sum"), language: "python", code: "mine", result: null, changed: false, messages: [] });
        expect(sent[0]!.ai).toEqual(AI);
        expect(log()!.querySelector('[role="status"]')!.textContent).toBe("Thinking");
        // A second click asks for nothing, and the button keeps the focus
        await press("Give me a hint");
        expect([sent.length, ask.getAttribute("aria-disabled"), document.activeElement === ask]).toEqual([1, "true", true]);

        await code("mine, and more");
        await run("passed");
        await sent[0]!.answer("What do you look for in each step?");
        expect(log()!.textContent).toBe("What do you look for in each step?");
        expect(document.activeElement).toBe(ask);
        expect([notice().textContent, sound.playHintSound.mock.calls]).toEqual(["", []]);
    });

    it("say that they are there to somebody who asked and went back to the code", async () => {
        setWide(false);
        await practise();
        for (const end of [() => sent[0]!.answer("What do you look for?"), () => sent[1]!.fail(new InterviewApiError(502, "Groq did not answer."))]) {
            await press("Hints");
            await press("Give me a hint");
            await press("Code");
            await end();
            expect(pressed("Code")).toBe("true");
        }
        expect(notice().querySelector("strong")!.textContent).toBe("The AI could not write a hint.");
        // They wait for it, so nobody has to say it aloud
        expect(sound.playHintSound).not.toHaveBeenCalled();
        await press("Hints");
        expect([notice().textContent, log()!.textContent]).toEqual(["", "What do you look for?Groq did not answer. No hint comes by itself until you ask for one."]);
    });

    it("answer what somebody writes back, with the hints so far", async () => {
        await practise();
        await press("Hints");
        await press("Give me a hint");
        await sent[0]!.answer("Which numbers have you seen?");
        field().focus();
        await say("  I do not understand ");
        expect(sent[1]!.request.messages).toEqual([{ role: "assistant", content: "Which numbers have you seen?" }, { role: "user", content: "I do not understand" }]);
        expect([field().disabled, field().value]).toEqual([true, ""]);
        field().blur();
        await sent[1]!.answer("Go through the first example.");
        expect(document.activeElement).toBe(field());
        expect([...log()!.querySelectorAll(".rm-said")].map((p) => p.textContent)).toEqual(["Which numbers have you seen?", "I do not understand", "Go through the first example."]);

        // Not when they went on with something else meanwhile
        await say("And now?");
        button("Problem").focus();
        await sent[2]!.answer("Look at line 1.");
        expect(document.activeElement).toBe(button("Problem"));
    });

    it("come by themselves after 3 quiet minutes, and only say so", async () => {
        await practise();
        await wait(QUIET_MS);
        expect(sent[0]!.request.reason).toBe("quiet");
        expect([notice().textContent, log()!.querySelector('[role="status"]')]).toEqual(["", null]);
        await sent[0]!.answer("What do you look for?");
        // One announcement: the list is not in view
        expect([notice().querySelectorAll('[role="status"]').length, notice().querySelector("strong")!.textContent, isInView()]).toEqual([1, "I added a hint.", false]);
        expect([pressed("Problem"), sound.playHintSound.mock.calls]).toEqual(["true", [["added"]]]);

        await press("Show it");
        expect([isInView(), pressed("Hints"), notice().textContent]).toEqual([true, "true", ""]);
        expect(document.activeElement!.textContent).toBe("What do you look for?");

        // In view, the list says it and no notice
        await wait(QUIET_MS);
        await sent[1]!.answer("Look at line 1.");
        expect([log()!.textContent, notice().textContent]).toEqual(["What do you look for?Look at line 1.", ""]);
        expect(sound.playHintSound).toHaveBeenLastCalledWith("another");
        await press("Problem");
        expect(notice().textContent).toBe("");
    });

    it("tell somebody who reads an older hint about the new one, and do not move the list", async () => {
        await practise();
        await press("Hints");
        await press("Give me a hint");
        await sent[0]!.answer("What do you look for?");
        const scrollTo = vi.spyOn(HTMLElement.prototype, "scrollTo");
        const place = (scrollTop: number) => act(async () => {
            Object.defineProperties(log()!, { scrollHeight: { configurable: true, value: 900 }, clientHeight: { configurable: true, value: 300 }, scrollTop: { configurable: true, value: scrollTop } });
            log()!.dispatchEvent(new Event("scroll"));
        });
        await place(100);
        await wait(QUIET_MS);
        await sent[1]!.answer("Look at line 1.");
        expect(notice().textContent).toContain("I added another hint.");
        expect(scrollTo).not.toHaveBeenCalled();
        await place(600);
        expect(notice().textContent).toBe("");
        scrollTo.mockRestore();
    });

    it("come after the third failed run, about the failing test", async () => {
        await practise();
        for (const kind of ["run", "test", "run"] as const) await run("wrong", kind);
        await wait(READ_MS);
        expect(sent[0]!.request).toMatchObject({ reason: "failed", result: expect.stringContaining("Your answer: [0, 1]") });
        await sent[0]!.answer("What is 4 + 9?");
        expect(notice().textContent).toContain("I added a hint about the failing test.");
        expect(sound.playHintSound.mock.calls).toEqual([["failing"]]);
        await press("Dismiss");
        expect([notice().textContent, pressed("Problem")]).toEqual(["", "true"]);

        // Later the AI hears that the result belongs to older code
        await code("mine, better");
        await wait(QUIET_MS);
        expect(sent[1]!.request).toMatchObject({ reason: "quiet", code: "mine, better", changed: true, result: expect.stringContaining("The code has changed since this run.") });
        // The result of another file says nothing about this one
        await sent[1]!.answer("Good.");
        await code("other", "two-sum.java");
        await press("Hints");
        await press("Give me a hint");
        expect(sent[2]!.request.result).toBeNull();
    });

    it("come after failed runs also when the editor tells about the last key after the result", async () => {
        await practise();
        await code("min");
        for (let i = 0; i < 3; i++) await run("wrong");
        await code("mine");
        await wait(READ_MS);
        expect(sent.map((s) => [s.request.reason, s.request.code])).toEqual([["failed", "mine"]]);
    });

    it.each([
        ["keydown", () => box.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }))],
        ["pointerdown", () => box.dispatchEvent(new Event("pointerdown", { bubbles: true }))],
        ["wheel", () => box.dispatchEvent(new Event("wheel", { bubbles: true }))],
    ])("do not come by themselves while somebody is busy: %s", async (_, doSomething) => {
        await practise();
        // Also when a part of the page keeps the event for itself
        const keep = (e: Event) => e.stopPropagation();
        for (const type of ["keydown", "pointerdown", "wheel"]) document.body.addEventListener(type, keep, true);
        await wait(QUIET_MS - 1);
        await act(async () => { doSomething(); });
        for (const type of ["keydown", "pointerdown", "wheel"]) document.body.removeEventListener(type, keep, true);
        await wait(QUIET_MS - 1);
        expect(sent).toHaveLength(0);
        await wait(1);
        expect(sent).toHaveLength(1);
    });

    it("never come while the page is not in view", async () => {
        await practise();
        const setHidden = (value: boolean) => act(async () => {
            Object.defineProperty(document, "hidden", { configurable: true, value });
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await setHidden(true);
        await wait(10 * QUIET_MS);
        await setHidden(false);
        Reflect.deleteProperty(document, "hidden");
        await wait(QUIET_MS - 1);
        expect(sent).toHaveLength(0);
        await wait(1);
        expect(sent).toHaveLength(1);
    });

    it.each<[string, () => Promise<void>]>([
        ["the code changed", () => code("mine!")],
        ["the tests passed", () => run("passed")],
        ["another language is open", () => code("mine", "two-sum.java")],
        ["they turned the hints off", () => press("AI hints")],
        ["another problem is open", () => open("three-sum")],
    ])("are thrown away when they come too late: %s", async (_, change) => {
        await practise();
        await wait(QUIET_MS);
        await change();
        expect(sent[0]!.signal.aborted).toBe(true);
        await sent[0]!.answer("Too late");
        expect(box.textContent).not.toContain("Too late");
        expect([notice().textContent, sound.playHintSound.mock.calls]).toEqual(["", []]);
    });

    it("use the one that is on its way when somebody asks, and stop it when somebody writes", async () => {
        await practise();
        await wait(QUIET_MS);
        await press("Hints");
        await press("Give me a hint");
        expect([sent.length, log()!.querySelector('[role="status"]')!.textContent]).toEqual([1, "Thinking"]);
        // Now they asked for it, so it comes in any case
        await code("mine!");
        await sent[0]!.answer("What do you look for?");
        expect([log()!.textContent, sound.playHintSound.mock.calls]).toEqual(["What do you look for?", []]);

        await wait(QUIET_MS);
        await say("Is line 1 wrong?");
        expect([sent.length, sent[1]!.signal.aborted, sent[2]!.request.messages.at(-1)!.content]).toEqual([3, true, "Is line 1 wrong?"]);
        await sent[2]!.answer("No, it is right.");
        expect(log()!.textContent).toBe("What do you look for?Is line 1 wrong?No, it is right.");
    });

    it("stop after all tests passed, until a run fails", async () => {
        await practise();
        await run("passed", "test");
        await wait(QUIET_MS);
        expect(sent).toHaveLength(0);
        await run("wrong");
        await wait(QUIET_MS);
        expect(sent).toHaveLength(1);
        await sent[0]!.answer("What do you look for?");

        // Or until they start again with fresh code
        await run("passed", "test");
        await act(async () => given.editor.onFileChange(null));
        await code("starter");
        await wait(QUIET_MS);
        expect(sent).toHaveLength(2);
    });

    it("say once that the AI has an error, and then wait until somebody asks", async () => {
        await practise();
        await wait(QUIET_MS);
        await sent[0]!.fail(new InterviewApiError(502, "Groq did not answer."));
        expect(notice().querySelector("strong")!.textContent).toBe("The AI could not write a hint.");
        expect(sound.playHintSound).not.toHaveBeenCalled();
        await press("Show why");
        expect(document.activeElement!.textContent).toBe("Groq did not answer. No hint comes by itself until you ask for one.");
        for (let i = 0; i < 3; i++) await run("wrong");
        await wait(QUIET_MS);
        expect(sent).toHaveLength(1);

        await press("Give me a hint");
        // The error is no part of the conversation
        expect(sent[1]!.request.messages).toEqual([]);
        await sent[1]!.answer("What do you look for?");
        await wait(QUIET_MS);
        expect(sent).toHaveLength(3);
    });

    it("work on a phone too, where the code stays in view", async () => {
        setWide(false);
        addKey();
        await open("two-sum");
        await code("mine");
        const parts = () => [...box.querySelectorAll('[role="group"][aria-label="Show"] button')].map((b) => b.textContent);
        expect(parts()).toEqual(["Problem", "Code", "Submissions", "Scratchpad"]);
        await press("AI hints");
        expect(parts()).toEqual(["Problem", "Code", "Hints", "Submissions", "Scratchpad"]);
        expect([pressed("Hints"), isInView()]).toEqual(["true", true]);
        await press("Code");
        await wait(QUIET_MS);
        await sent[0]!.answer("What do you look for?");
        expect([pressed("Code"), isInView()]).toEqual(["true", false]);
        await press("Show it");
        expect([pressed("Hints"), isInView(), document.activeElement!.textContent]).toEqual(["true", true, "What do you look for?"]);
        await press("AI hints");
        expect([pressed("Problem"), box.querySelector("h1")!.closest(".hidden")]).toEqual(["true", null]);
    });

    it("keep quiet when somebody turned the sound off, also on the next problem", async () => {
        await practise();
        const box2 = () => box.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        expect(box2().checked).toBe(true);
        await act(async () => box2().click());
        await open("three-sum");
        await code("mine", "three-sum.py");
        sound.unlockHintSound.mockClear();
        await act(async () => { box.click(); });
        expect([box2().checked, sound.unlockHintSound.mock.calls.length]).toEqual([false, 0]);
        await wait(QUIET_MS);
        await sent[0]!.answer("What do you look for?");
        expect(notice().textContent).toContain("I added a hint.");
        expect(sound.playHintSound).not.toHaveBeenCalled();
    });

    it("unlock the sound with the first click after a reload", async () => {
        addKey();
        localStorage.setItem("quickdraw:hints:me", "on");
        await open("two-sum");
        expect(sound.unlockHintSound).not.toHaveBeenCalled();
        await act(async () => { box.click(); });
        expect(sound.unlockHintSound).toHaveBeenCalled();
    });

    it("can be turned on where the browser stores nothing", async () => {
        const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
        await open("two-sum");
        await press("AI hints");
        expect([pressed("AI hints"), isInView()]).toEqual(["true", true]);
        refuse.mockRestore();
        await press("AI hints");
        expect(pressed("AI hints")).toBe("false");
    });

    it("cut a long file, and every problem fits", async () => {
        await practise();
        await code("x".repeat(HINT_LIMITS.code + 1));
        await press("Hints");
        await press("Give me a hint");
        const { code: cut } = sent[0]!.request;
        expect([cut.length, cut.endsWith("x\n(the rest is left out)")]).toEqual([HINT_LIMITS.code, true]);
        for (const { id } of DSA_PROBLEMS) expect(problemForHint(id).length, id).toBeLessThanOrEqual(HINT_LIMITS.problem);
    });
});
