// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

const api = vi.hoisted(() => ({ openPractice: vi.fn(), dsaProgress: vi.fn(), saveDsaProgress: vi.fn(), dsaSubmissions: vi.fn(), dsaSubmission: vi.fn() }));
/** What the page gives to the parts that load later. */
const given = vi.hoisted(() => ({ editor: null as any }));
const useRoomSocket = vi.hoisted(() => vi.fn());
const wakeBackends = vi.hoisted(() => vi.fn());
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
import { ASLEEP_AFTER_MS, WAKING_TEXT } from "@/lib/wake-backends";
import { PracticePage } from "./PracticePage";

let root: Root, box: HTMLElement;
const open = (problemId: string) => act(async () => root.render(<PracticePage key={problemId} problemId={problemId} />));
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
const press = (name: string) => act(async () => button(name).click());
const setWide = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() { }, removeEventListener() { } }));
const parts = () => box.querySelectorAll('[data-testid="part"]').length;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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
