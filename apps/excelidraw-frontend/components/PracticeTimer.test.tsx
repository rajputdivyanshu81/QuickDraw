// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("./Timer", () => ({ playAlarm: vi.fn() }));
import { PracticeTimer } from "./PracticeTimer";
import { playAlarm } from "./Timer";

let root: Root, box: HTMLElement;
const mount = async () => { root = createRoot(box); await act(async () => root.render(<PracticeTimer />)); };
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)!.trim() === name);
const press = (name: string) => act(async () => button(name)!.click());
const wait = (minutes: number) => act(async () => { await vi.advanceTimersByTimeAsync(minutes * 60_000); });
const time = () => box.querySelector("[role=timer]")?.textContent;

beforeEach(async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    localStorage.clear();
    box = document.body.appendChild(document.createElement("div"));
    await mount();
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it("is off until someone chooses a time, then counts, pauses and stops", async () => {
    expect(time()).toBeUndefined();
    await press("Timer");
    await press("20 min");
    expect(time()).toBe("20:00");
    expect(document.activeElement).toBe(button("Pause the timer"));
    await wait(1);
    expect(time()).toBe("19:00");
    await press("Pause the timer");
    await wait(30);
    expect(time()).toBe("19:00");
    expect(document.activeElement).toBe(button("Go on with the timer"));
    await press("Go on with the timer");
    await wait(1);
    expect(time()).toBe("18:00");
    await press("Stop the timer");
    expect(time()).toBeUndefined();
    expect(localStorage).toHaveLength(0);
    expect(document.activeElement).toBe(button("Timer"));
});

it("survives a reload", async () => {
    await press("Timer");
    await press("45 min");
    await wait(5);
    act(() => root.unmount());
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await mount();
    expect(time()).toBe("30:00");
});

it("speaks at 5 minutes and 1 minute only, and tells the end once", async () => {
    await press("Timer");
    await press("20 min");
    const said = () => box.querySelector("[role=status]")!.textContent;
    await wait(14);
    expect(said()).toBe("");
    await wait(1);
    expect(said()).toBe("5 minutes left");
    await wait(4);
    expect(said()).toBe("1 minute left");
    await wait(1);
    expect(box.querySelector("[role=alert]")!.textContent).toContain("Your 20 minutes are up. Nothing changed in your code.");
    await wait(5);
    expect(playAlarm).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    await mount();
    expect(box.querySelector("[role=alert]")).not.toBeNull();
    expect(playAlarm).toHaveBeenCalledTimes(1);
    await press("Dismiss");
    expect(box.querySelector("[role=alert]")).toBeNull();
});

it("follows another window", async () => {
    await press("Timer");
    await press("30 min");
    localStorage.clear();
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: null })); });
    expect(time()).toBeUndefined();
});
