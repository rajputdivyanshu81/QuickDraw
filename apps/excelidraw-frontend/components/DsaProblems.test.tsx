// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));
vi.mock("@/config", () => ({ HTTP_BACKEND: "http://api" }));
vi.mock("@/lib/wake-backends", () => ({ wakeBackends: () => ({ http: Promise.resolve(true), ws: Promise.resolve(true) }) }));
import { DsaProblems } from "./DsaProblems";

let root: Root, box: HTMLElement;
const show = async (days: string[]) => {
    vi.stubGlobal("fetch", async () => Response.json({ progress: [], days }));
    await act(async () => root.render(<DsaProblems />));
};
const graph = () => box.querySelector(".iv-year")!;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 25, 0, 30) });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("shows a square for each day of the year, with today on the clock of the person", async () => {
    await show(["2026-12-25", "2026-12-23"]);
    expect(graph().textContent).toContain("You practised on 2 days in the last 12 months.");
    expect(graph().querySelectorAll("i")).toHaveLength(365);
    expect(graph().querySelectorAll("i.is-done")).toHaveLength(2);
    const today = graph().querySelectorAll("i.is-today");
    expect(today).toHaveLength(1);
    expect(today[0]!.getAttribute("title")).toMatch(/25.*2026, today: practised$/);
});

it("says how to begin when there is no practice yet", async () => {
    await show([]);
    expect(graph().textContent).toContain("Press Submit on a problem");
    expect(graph().querySelectorAll("i.is-done")).toHaveLength(0);
});
