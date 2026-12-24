// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

const api = vi.hoisted(() => ({ openPractice: vi.fn(), dsaProgress: vi.fn() }));
const useRoomSocket = vi.hoisted(() => vi.fn());
const wakeBackends = vi.hoisted(() => vi.fn());
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="part" /> }));
vi.mock("@/hooks/useInterviews", async () => {
    const { useEffect, useState } = await import("react");
    return {
        useInterviewsApi: () => api,
        useLoad: (load: () => Promise<unknown>) => {
            const [state, setState] = useState<{ data: unknown; error: unknown }>({ data: null, error: null });
            useEffect(() => { load().then((data) => setState({ data, error: null }), (error) => setState({ data: null, error })); }, [load]);
            return { ...state, reload: vi.fn() };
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
const parts = () => box.querySelectorAll('[data-testid="part"]').length;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() { }, removeEventListener() { } }));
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
