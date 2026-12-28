// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { removeAiSettings, saveAiSettings } from "@/lib/ai-settings";
import { formatDate } from "@/lib/interview-labels";
import { InterviewApiError } from "@/lib/interviews-api";

const api = vi.hoisted(() => ({ setAi: vi.fn(), pauseAi: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: "me" }) }));
vi.mock("@/hooks/useInterviews", () => ({ useInterviewsApi: () => api }));
import { AiSwitch } from "./AiSwitch";

type Props = React.ComponentProps<typeof AiSwitch>;
const NOW = Date.parse("2026-12-28T10:00:00Z");
const running = { aiEnabled: true, aiPaused: false, voice: { minutes: 45, again: null }, startedAt: "2026-12-28T09:50:00Z", endedAt: null };
const planned = { ...running, startedAt: null };
const finished = { ...running, endedAt: "2026-12-28T09:59:00Z" };

let root: Root, box: HTMLElement;
const onChange = vi.fn(), onFailed = vi.fn();
const show = (interview: Partial<Props["interview"]>, props: Partial<Props> = {}) => act(async () => root.render(
    <AiSwitch roomId="7" problem="Two Sum" place="room" onChange={onChange} onFailed={onFailed} {...props} interview={{ ...running, ...interview }} />
));
const toggle = () => box.querySelector<HTMLInputElement>("input[role=switch]")!;
const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === text);
const press = (target: HTMLElement) => act(async () => target.click());
const status = () => box.querySelector("[role=status]")!.textContent;
/** Each thing that the AI needs, with + for what is there and - for what is missing. */
const needs = () => [...box.querySelectorAll("li")].map((li) => `${li.querySelector("[aria-label=Ready]") ? "+" : "-"} ${li.textContent}`);
const time = (minutes: number) => new Date(NOW + minutes * 60_000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers({ now: NOW });
    vi.resetAllMocks();
    localStorage.clear();
    saveAiSettings("me", { provider: "anthropic", apiKey: "sk-ant-test-key", model: "claude-opus-5-6" });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("off: says what it does, and turning it on takes away an old pause", async () => {
    await show({ aiEnabled: false, aiPaused: true });
    expect(box.textContent).toContain("Only interviewers can turn it on, and it uses your AI key.");
    expect([toggle().checked, needs(), status(), button("Go on")]).toEqual([false, [], "", undefined]);
    api.setAi.mockResolvedValue({ aiEnabled: true, aiPaused: false });
    await press(toggle());
    expect(api.setAi).toHaveBeenCalledWith("7", true);
    expect(onChange).toHaveBeenCalledWith({ aiEnabled: true, aiPaused: false });
});

it("before the start: starts with the interview, and lists what it needs", async () => {
    await show(planned, { place: "page" });
    expect(status()).toBe("Starts with the interview.");
    expect(needs()).toEqual(["+ Your AI key", "+ Problem: Two Sum", "+ Voice minutes: enough for 45 minutes"]);
    expect(button("Pause AI")).toBeUndefined();
    await show(planned, { problem: null });
    expect(status()).toBe("Starts with the interview, once you show a problem.");
});

it("while the interview runs: says what is missing, and notices a key from another tab", async () => {
    const saved = localStorage.getItem("quickdraw:ai:me")!;
    removeAiSettings("me", "anthropic");
    const again = "2027-01-01T00:00:00Z";
    await show({ voice: { minutes: 0, again } }, { problem: null });
    expect(status()).toBe("Waits for new voice minutes.");
    expect(needs()).toEqual(["- No AI key in this browser. Add your AI key", "- Show a problem first", `- No voice minutes left. New ones come on ${formatDate(again)}.`]);
    // In the same tab it would end the calls of the room
    expect(box.querySelector("a")!.getAttribute("href")).toBe("/settings");
    expect(box.querySelector("a")!.target).toBe("_blank");

    await show({}, { problem: null });
    expect(status()).toBe("Starts when you show a problem.");
    await show({});
    expect(status()).toBe("Needs an AI key from you or another interviewer.");
    // The settings open in another tab, and the browser tells the others what was saved there
    localStorage.setItem("quickdraw:ai:me", saved);
    await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: "quickdraw:ai:me" })));
    expect(status()).toBe("Ready. The candidate can join with one click.");
    expect(needs()).toEqual(["+ Your AI key", "+ Problem: Two Sum", `+ Voice minutes: until ${time(45)}`]);
});

it("the end of the voice minutes does not jump with each answer, but follows a real change", async () => {
    await show({ voice: { minutes: 45, again: null } });
    vi.setSystemTime(NOW + 15_000);
    await show({ voice: { minutes: 44, again: null } });
    expect(needs()[2]).toBe(`+ Voice minutes: until ${time(45)}`);
    await show({ voice: { minutes: 20, again: null } });
    expect(needs()[2]).toBe(`+ Voice minutes: until ${time(20)}`);
    // An older server says nothing about it
    await show({ voice: undefined });
    expect(needs()).toHaveLength(2);
});

it("a server without AI voice: cannot be turned on, only off", async () => {
    await show({ aiEnabled: false, voice: null });
    expect(toggle().disabled).toBe(true);
    // Not in the label, which is pale while it is disabled
    expect(status()).toContain("This server has no AI voice");
    expect(box.querySelector("label")!.textContent).toBe("AI interviewer Off");
    await show({ voice: null });
    expect([toggle().checked, toggle().disabled, needs(), button("Pause AI")]).toEqual([true, false, [], undefined]);
    expect(status()).toContain("This server has no AI voice");
});

it("pauses the AI and lets it go on", async () => {
    await show({});
    api.pauseAi.mockResolvedValue({ aiPaused: true });
    await press(button("Pause AI")!);
    expect(api.pauseAi).toHaveBeenCalledWith("7", true);
    expect(onChange).toHaveBeenCalledWith({ aiPaused: true });
    await show({ aiPaused: true });
    expect(status()).toBe("Paused. It hears and says nothing until you press Go on.");
    expect(button("Go on")).toBeDefined();
    await show(finished);
    expect([status(), needs(), button("Pause AI")]).toEqual(["The interview is finished, so the AI interviewer has left.", [], undefined]);
});

it("says nothing about the pause while nobody knows whether the AI has heard of it", async () => {
    await show({});
    api.pauseAi.mockRejectedValue(new InterviewApiError(502, "The AI interviewer may not have heard that it has to pause."));
    await press(button("Pause AI")!);
    // The server has saved it all the same
    await show({ aiPaused: true });
    expect([status(), !!button("Pause AI")]).toEqual(["", true]);
    api.pauseAi.mockResolvedValue({ aiPaused: true });
    await press(button("Pause AI")!);
    expect([status(), !!button("Go on")]).toEqual(["Paused. It hears and says nothing until you press Go on.", true]);

    api.pauseAi.mockRejectedValue(new InterviewApiError(0, "We couldn't reach QuickDraw."));
    await press(button("Go on")!);
    expect([status(), !!button("Go on")]).toEqual(["", true]);
    // Without the button nothing is unsure any more
    await show(finished);
    expect(status()).toContain("The interview is finished");
});

it("after a failed off it stays on, whatever the server has saved, until off worked", async () => {
    await show({});
    api.setAi.mockRejectedValue(new InterviewApiError(502, "The AI is off but may still be in the call. Turn it off again."));
    await press(toggle());
    expect(onFailed).toHaveBeenCalledTimes(1);
    await show({ aiEnabled: false });
    expect([toggle().checked, button("Pause AI")]).toEqual([true, undefined]);
    expect(box.querySelector("[role=alert]")!.textContent).toContain("may still be in the call");

    api.setAi.mockResolvedValue({ aiEnabled: false, aiPaused: false });
    await press(button("Turn it off again")!);
    expect(api.setAi.mock.calls).toEqual([["7", false], ["7", false]]);
    expect([toggle().checked, box.querySelector("[role=alert]")]).toEqual([false, null]);
});

it("forgets a failed on once it turns out that it worked", async () => {
    await show({ aiEnabled: false });
    api.setAi.mockRejectedValue(new InterviewApiError(0, "We couldn't reach QuickDraw."));
    await press(toggle());
    expect([toggle().checked, box.querySelector("[role=alert]")!.textContent]).toEqual([false, "We couldn't reach QuickDraw."]);
    await show({ aiEnabled: true });
    expect([toggle().checked, box.querySelector("[role=alert]")]).toEqual([true, null]);
});

it("the page of the interview turns it on only before the start, and off at any time", async () => {
    await show({ ...planned, aiEnabled: false }, { place: "page" });
    expect(toggle().disabled).toBe(false);
    await show({ aiEnabled: false }, { place: "page" });
    expect(toggle().disabled).toBe(true);
    expect(box.textContent).toContain("Turn it on in the room, in Interviewer tools.");
    for (const place of ["page", "room", "window"] as const) {
        await show({ ...finished, aiEnabled: false }, { place });
        expect([toggle().disabled, status()]).toEqual([true, "The interview is finished."]);
    }

    await show({}, { place: "page" });
    expect([toggle().disabled, needs(), button("Pause AI")]).toEqual([false, [], undefined]);
    // The server has saved it, but could not close the call. This may not take away the way to try again.
    api.setAi.mockRejectedValue(new InterviewApiError(502, "Turn it off again."));
    await press(toggle());
    await show({ aiEnabled: false }, { place: "page" });
    expect([toggle().checked, toggle().disabled, !!button("Turn it off again")]).toEqual([true, false, true]);
});

it("only the interviewer's own window says that somebody has to listen in", async () => {
    const hint = () => box.textContent!.includes("press Listen in in the window of the room, or the AI has no key");
    await show({});
    expect(hint()).toBe(false);
    await show({}, { place: "window" });
    expect(hint()).toBe(true);
    for (const [interview, props] of [[planned, {}], [finished, {}], [{ aiEnabled: false }, {}], [{}, { problem: null }]] as const) {
        await show(interview, { place: "window", ...props });
        expect(hint()).toBe(false);
    }
});
