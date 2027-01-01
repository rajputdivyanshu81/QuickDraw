// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { InterviewStatus } from "@/hooks/useInterviews";
import type { LiveStage } from "@/hooks/useInterviewStage";
import { saveAiSettings } from "@/lib/ai-settings";
import { InterviewApiError, type InterviewDetails, type LiveInterview } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({
    api: { get: vi.fn(), getInterview: vi.fn(), report: vi.fn(), guide: vi.fn(), notes: vi.fn(), questions: vi.fn(), chooseQuestion: vi.fn(), setAi: vi.fn(), pauseAi: vi.fn(), create: vi.fn(), upcoming: vi.fn(), teams: vi.fn() },
    room: { socket: null as unknown, error: null, status: "live" },
}));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "me", getToken: async () => "t" }) }));
vi.mock("@/lib/interviews-api", async (load) => ({ ...await load<object>(), createInterviewsApi: () => mocks.api }));
vi.mock("@/hooks/useRoomSocket", () => ({ useRoomSocket: () => mocks.room }));
vi.mock("./People", () => ({ People: () => null }));
vi.mock("./InviteManager", () => ({ InviteManager: () => null }));
vi.mock("./RecordingList", () => ({ RoomRecordings: () => null }));
vi.mock("./WorkReport", () => ({ WorkReport: () => null }));

import { InterviewDetail } from "./InterviewDetail";
import { InterviewerConsole } from "./InterviewerConsole";
import { InterviewerPanel } from "./InterviewerPanel";
import { ScheduleInterview } from "./ScheduleInterview";
import { WaitingPanel } from "./WaitingPanel";

let root: Root, box: HTMLElement;
const show = (page: React.ReactNode) => act(async () => root.render(page));
const toggle = () => box.querySelector<HTMLInputElement>("input[role=switch]");
const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === text);
const press = (target: HTMLElement) => act(async () => target.click());
const has = (text: string) => box.textContent!.includes(text);
const LISTEN_IN = "Somebody has to press Listen in in the window of the room";

const interview = (change: Partial<LiveInterview> = {}): LiveInterview => ({
    roomId: 7, mode: "company", role: "INTERVIEWER", track: null, problemId: null, question: null, shownProblem: { screen: "dsa", problemId: "two-sum" },
    roundMinutes: 60, stage: "CLARIFY", stageEndsAt: null, startedAt: "2026-12-28T10:00:00Z", endedAt: null, workLocksAt: null,
    aiEnabled: true, aiPaused: false, voice: { again: null }, revealedHints: 0, pausedSeconds: null, createdAt: "2026-12-28T09:00:00Z",
    title: "Backend round", startsAt: null, candidateNotes: null, cancelledAt: null, followUps: [], followUpCount: 0, ...change,
});
/** The voice minutes of the month are used up. */
const usedUp = { voice: { again: "2027-01-01T00:00:00Z" } };
const answer = (change?: Partial<LiveInterview>): InterviewDetails => ({ interview: interview(change), reviews: [], members: [] });
/** What the server has now, as each request tells it. */
const serverHas = (change?: Partial<LiveInterview>) => {
    mocks.api.get.mockResolvedValue(answer(change));
    mocks.api.getInterview.mockResolvedValue(answer(change));
    // The report comes without the voice minutes
    mocks.api.report.mockResolvedValue({ ...answer({ ...change, voice: undefined }), notes: [], scoreFirst: false, document: "", code: null });
};

const patch = vi.fn(), refresh = vi.fn();
const panel = (change?: Partial<LiveInterview>, live: LiveStage | null = null) => show(
    <InterviewerPanel roomId="7" status={{ details: answer(change), refused: false, refresh, patch } as InterviewStatus} live={live} open onClose={() => { }} />
);
let socket: EventTarget & { readyState: number; send: ReturnType<typeof vi.fn> };
/** Everyone in the room gets this after each change. It does not tell the problem. */
const socketSays = (change: Partial<LiveInterview> = {}) => act(async () => {
    const { stage, stageEndsAt, startedAt, endedAt, aiEnabled, aiPaused, revealedHints, pausedSeconds } = interview(change);
    socket.dispatchEvent(new MessageEvent("message", {
        data: JSON.stringify({ type: "interview_state", roomId: "7", serverNow: new Date().toISOString(), stage, stageEndsAt, startedAt, endedAt, aiEnabled, aiPaused, revealedHints, pausedSeconds }),
    }));
});

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    saveAiSettings("me", { provider: "anthropic", apiKey: "sk-ant-test-key", model: "claude-opus-5-6" });
    socket = Object.assign(new EventTarget(), { readyState: WebSocket.OPEN as number, send: vi.fn() });
    mocks.room.socket = socket;
    mocks.api.guide.mockResolvedValue({ guide: null, ownGuide: null });
    mocks.api.notes.mockResolvedValue({ notes: [] });
    mocks.api.questions.mockResolvedValue({ questions: [] });
    mocks.api.upcoming.mockResolvedValue({ interviews: [] });
    mocks.api.teams.mockResolvedValue({ teams: [] });
    serverHas();
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });

it("in the room: the first tool, with the name of the problem that is shown", async () => {
    await panel();
    expect(box.querySelector(".iv-panel-group")!.firstElementChild!.getAttribute("aria-label")).toBe("AI interviewer");
    expect([toggle()!.checked, has("Problem: Two Sum"), has("Ready. The candidate can join"), has(LISTEN_IN)]).toEqual([true, true, true, false]);
    mocks.api.pauseAi.mockResolvedValue({ aiPaused: true });
    await press(button("Pause AI")!);
    expect(patch).toHaveBeenLastCalledWith({ aiPaused: true });
    mocks.api.setAi.mockResolvedValue({ aiEnabled: false, aiPaused: false });
    await press(toggle()!);
    expect(patch).toHaveBeenLastCalledWith({ aiEnabled: false, aiPaused: false });

    await panel({ shownProblem: null });
    expect(has("Show a problem first")).toBe(true);
    await panel({ track: "LLD", problemId: "parking-lot" });
    expect(has("Problem: Design a Parking Lot")).toBe(true);
});

it("in the room: hears of the start and the end from the socket first", async () => {
    const stage = (change: Partial<LiveInterview>) => ({ ...interview(change), serverNow: "2026-12-28T10:00:00Z", offset: 0 }) as unknown as LiveStage;
    await panel({ startedAt: null }, stage({}));
    expect(button("Pause AI")).toBeDefined();
    await panel({}, stage({ endedAt: "2026-12-28T11:00:00Z" }));
    expect(button("Pause AI")).toBeUndefined();
});

it("choosing a question is no press of the switch, which would open or close the AI in the room", async () => {
    await panel({ startedAt: null, shownProblem: null, aiEnabled: false });
    mocks.api.chooseQuestion.mockResolvedValue(answer({ startedAt: null, track: "LLD", problemId: "parking-lot", aiEnabled: true, aiPaused: true }));
    await press(button("Use this question")!);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0]![0]).toMatchObject({ track: "LLD", problemId: "parking-lot" });
    expect(patch.mock.calls[0]![0]).not.toHaveProperty("aiEnabled");
    expect(patch.mock.calls[0]![0]).not.toHaveProperty("aiPaused");
});

it("in the own window: says that somebody has to listen in, and tells the room of a press", async () => {
    serverHas({ aiEnabled: false });
    await show(<InterviewerConsole roomId="7" />);
    await socketSays({ aiEnabled: false });
    expect([toggle()!.checked, has(LISTEN_IN)]).toEqual([false, false]);
    serverHas();
    mocks.api.setAi.mockResolvedValue({ aiEnabled: true, aiPaused: false });
    socket.send.mockClear();
    await press(toggle()!);
    expect([toggle()!.checked, has(LISTEN_IN)]).toEqual([true, true]);
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: "interview_refresh", roomId: "7" }));
});

it("in the own window: follows the problem and the pause of the others in the room", async () => {
    serverHas({ shownProblem: null });
    await show(<InterviewerConsole roomId="7" />);
    await socketSays();
    expect([has("Show a problem first"), has(LISTEN_IN)]).toEqual([true, false]);
    serverHas();
    await socketSays();
    expect([has("Problem: Two Sum"), has(LISTEN_IN)]).toEqual([true, true]);
    serverHas({ aiPaused: true });
    await socketSays({ aiPaused: true });
    expect([button("Go on") !== undefined, has("Paused. It hears and says nothing")]).toEqual([true, true]);
});

it("in the own window: a chosen question does not change, so the socket causes no requests", async () => {
    const chosen = { track: "LLD", problemId: "parking-lot" } as const;
    serverHas(chosen);
    await show(<InterviewerConsole roomId="7" />);
    const before = mocks.api.get.mock.calls.length;
    await socketSays(chosen);
    await socketSays(chosen);
    expect(mocks.api.get).toHaveBeenCalledTimes(before);
    // Someone else paused it
    serverHas({ ...chosen, aiPaused: true });
    await socketSays({ ...chosen, aiPaused: true });
    expect(mocks.api.get).toHaveBeenCalledTimes(before + 1);
    expect(button("Go on")).toBeDefined();
});

it("in the own window: the quick first answer does not hide that no voice minutes are left, even when it comes last", async () => {
    let quick!: (answer: InterviewDetails) => void;
    serverHas(usedUp);
    mocks.api.getInterview.mockReturnValue(new Promise((resolve) => { quick = resolve; }));
    await show(<InterviewerConsole roomId="7" />);
    expect(has("No voice minutes left.")).toBe(true);
    // As it comes over the network: without the field
    await act(async () => quick(JSON.parse(JSON.stringify({ interview: interview({ voice: undefined, title: "New title" }) }))));
    expect([has("No voice minutes left."), has("New title")]).toEqual([true, true]);
});

it("on its page: planned before the start, and says when no voice minutes are left, which the report leaves out", async () => {
    const planned = { startedAt: null, shownProblem: null, track: "LLD", problemId: "parking-lot" } as const;
    serverHas(planned);
    await show(<InterviewDetail roomId="7" />);
    expect([toggle()!.checked, toggle()!.disabled, has("voice minutes"), has("Starts with the interview.")]).toEqual([true, false, false, true]);
    expect(button("Pause AI")).toBeUndefined();
    serverHas({ ...planned, ...usedUp });
    await show(<InterviewDetail key="later" roomId="7" />);
    expect([has("No voice minutes left."), has("Waits for new voice minutes.")]).toEqual([true, true]);
});

it("on its page after the start: can only be turned off, and a failed off can be tried again", async () => {
    await show(<InterviewDetail roomId="7" />);
    expect([toggle()!.checked, toggle()!.disabled, button("Pause AI")]).toEqual([true, false, undefined]);
    mocks.api.setAi.mockRejectedValue(new InterviewApiError(502, "The AI may still be in the call."));
    serverHas({ aiEnabled: false });
    await press(toggle()!);
    expect([toggle()!.checked, has("The AI may still be in the call.")]).toEqual([true, true]);
    mocks.api.setAi.mockResolvedValue({ aiEnabled: false, aiPaused: false });
    await press(button("Turn it off again")!);
    expect([toggle()!.checked, toggle()!.disabled, has("Turn it on in the room, in Interviewer tools.")]).toEqual([false, true, true]);
});

it("a candidate gets no switch, no list and no pause, wherever they are", async () => {
    for (const startedAt of [null, "2026-12-28T10:00:00Z"]) {
        await panel({ role: "CANDIDATE", startedAt });
        expect(box.innerHTML).toBe("");
        serverHas({ role: "CANDIDATE", startedAt });
        await show(<InterviewDetail key={startedAt} roomId="7" />);
        expect(has("Backend round")).toBe(true);
        expect([toggle(), button("Pause AI"), has("AI key"), has("oice minutes")]).toEqual([null, undefined, false, false]);
        await show(<InterviewerConsole key={startedAt} roomId="7" />);
        expect(has("Only the interviewers can open this window.")).toBe(true);
        expect(toggle()).toBeNull();
    }
});

it("a candidate who waits hears of the AI only when it is on", async () => {
    const waiting = (change: Partial<LiveInterview>) => show(<WaitingPanel interview={interview({ role: "CANDIDATE", startedAt: null, ...change })} />);
    await waiting({});
    expect(has("An AI interviewer will take part.")).toBe(true);
    expect(box.querySelector("button, input, a, ul")).toBeNull();
    await waiting({ aiEnabled: false });
    expect(has("AI")).toBe(false);
    await waiting({ cancelledAt: "2026-12-28T09:30:00Z" });
    expect(has("AI")).toBe(false);
});

it("planning: can be turned on, and then says when this browser has no AI key", async () => {
    localStorage.clear();
    await show(<ScheduleInterview />);
    expect([toggle()!.checked, has("Only interviewers can turn it on"), has("No AI key in this browser")]).toEqual([false, true, false]);
    await press(toggle()!);
    expect(has("No AI key in this browser")).toBe(true);
    await act(async () => saveAiSettings("me", { provider: "anthropic", apiKey: "sk-ant-test-key", model: "claude-opus-5-6" }));
    expect(has("No AI key in this browser")).toBe(false);
});
