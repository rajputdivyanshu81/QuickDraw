// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InterviewStatus } from "@/hooks/useInterviews";
import type { RoomWork } from "@/lib/ai-workspace";
import { MAX_PICTURE_BYTES } from "@repo/common/limits";
import { formatDate } from "@/lib/interview-labels";
import type { LiveInterview } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({
    initDraw: vi.fn(), mounts: { code: 0, notes: 0 }, codeProps: {} as Record<string, unknown>, notesProps: {} as Record<string, unknown>,
    ai: {} as { getWork?: () => RoomWork; getPicture?: () => Promise<Blob | null>; interview?: ComponentProps<typeof VoiceInterviewer>["interview"] },
    tools: {} as InterviewStatus,
}));
vi.mock("@/draw", () => ({ initDraw: mocks.initDraw }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
// It asks again every 3 seconds, and then a request of one test would be counted in another
vi.mock("@/lib/wake-backends", async (original) => ({ ...await original<object>(), wakeBackends: () => ({ at: 0, http: Promise.resolve(true), ws: Promise.resolve(true) }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: "me", getToken: async () => "jwt" }), useUser: () => ({ user: null }) }));
vi.mock("next/dynamic", async () => {
    const { useEffect } = await import("react");
    return {
        default: () => function FakeCode(props: Record<string, unknown>) {
            mocks.codeProps = props;
            useEffect(() => { mocks.mounts.code++; }, []);
            return <textarea aria-label="fake code" />;
        }
    };
});
vi.mock("./DocumentEditor", async () => {
    const { useEffect } = await import("react");
    return {
        DocumentEditor: (props: Record<string, unknown>) => {
            mocks.notesProps = props;
            useEffect(() => { mocks.mounts.notes++; }, []);
            return <textarea aria-label="fake notes" />;
        }
    };
});
vi.mock("./RoomRail", () => ({
    RoomRail: ({ view, onView, textLabel, ai, talk, onShare }: { view: string; onView: (view: string) => void; textLabel: string; ai: React.ReactNode; talk: React.ReactNode; onShare?: () => void }) => (
        <nav data-view={view} data-text={textLabel} data-share={onShare ? "window" : "address"}>
            {["document", "both", "canvas"].map((v) => <button key={v} data-to={v} onClick={() => onView(v)} />)}{ai}{talk}
        </nav>
    )
}));
vi.mock("./VoiceInterviewer", () => ({
    VoiceInterviewer: ({ offered, ...props }: { offered: boolean }) => {
        mocks.ai = props;
        return <i data-ai={String(offered)} />;
    }
}));
vi.mock("./call/CallButton", () => ({ CallButton: () => <button data-call /> }));
vi.mock("./ChatSidebar", () => ({ ChatSidebar: () => null }));
vi.mock("./AssistantPanel", () => ({ AssistantPanel: () => null }));
vi.mock("./UmlEditor", () => ({ UmlEditor: () => null }));
vi.mock("./SequenceEditor", () => ({ MARGIN: 0, MAX_HEIGHT: 0, SequenceEditor: () => null }));
vi.mock("./interview/InterviewerPanel", () => ({
    panelTitle: () => "Tools",
    InterviewerPanel: ({ open, status }: { open: boolean; status: InterviewStatus }) => {
        mocks.tools = status;
        return <i data-tools={String(open)} />;
    }
}));

import type { RoomAccessMessage } from "@repo/common/share";
import { Canvas } from "./Canvas";
import type { VoiceInterviewer } from "./VoiceInterviewer";

let root: Root, box: HTMLElement;
const socket = Object.assign(new EventTarget(), { readyState: 0, send: vi.fn() }) as unknown as WebSocket;
const ORDINARY = { details: null, refused: true, refresh: async () => false, patch: () => { } } as unknown as InterviewStatus;
const interview = (change: Partial<LiveInterview>) => ({
    ...ORDINARY, refused: false,
    details: { reviews: [], interview: {
        roomId: 1, mode: "company", role: "OWNER", track: null, problemId: null, question: null, roundMinutes: 60, stage: "CLARIFY", stageEndsAt: null,
        startedAt: "2026-01-01T00:00:00Z", endedAt: null, workLocksAt: null, aiEnabled: false, revealedHints: 0, pausedSeconds: null, cancelledAt: null,
        followUps: [], followUpCount: 0, ...change
    } }
}) as unknown as InterviewStatus;

const show = (status = ORDINARY, access?: RoomAccessMessage) => act(async () => root.render(<Canvas roomId="1" socket={socket} token={`a.${btoa('{"sub":"me"}')}.c`} interviewStatus={status} access={access} />));
const open = async (query: string, status?: InterviewStatus) => {
    window.history.replaceState(null, "", `/canvas/1${query}`);
    await show(status);
};
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => box.querySelector<T>(selector);
const switcher = () => $('[aria-label="Your screen"]');
const press = (name: string) => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const view = () => $("nav")!.dataset.view;
const tabs = () => [...box.querySelectorAll('[role="tab"]')].map((t) => `${t.textContent}${t.getAttribute("aria-selected") === "true" ? "*" : ""}`).join(" ");
const alt = (digit: number) => act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: `Digit${digit}`, bubbles: true })); });
const visible = (label: string) => !$(`[aria-label="${label}"]`)!.closest("[hidden], .hidden");

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("ResizeObserver", class { constructor(private measured: () => void) { } observe() { this.measured(); } disconnect() { } });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    const noop = () => { };
    mocks.initDraw.mockResolvedValue(new Proxy({}, { get: (_, key) => key === "then" ? undefined : key === "shapes" ? () => [] : noop }));
    mocks.initDraw.mockClear();
    mocks.mounts = { code: 0, notes: 0 };
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("an ordinary room opens on the board, with a switch", async () => {
    await open("");
    expect(switcher()!.textContent).toBe("BoardHLDLLDDSA");
    expect([view(), tabs(), $("nav")!.dataset.text]).toEqual(["canvas", "", "Notes"]);
    expect(mocks.mounts).toEqual({ code: 0, notes: 0 });
});

it("someone who may only look changes nothing, and that can change while the board is open", async () => {
    await open("?screen=lld");
    await press("Code");
    const editor = { id: 1, role: "EDITOR", canEdit: true } as const;
    await show(ORDINARY, editor);
    expect($('[aria-label="Undo"]')).not.toBeNull();
    expect(box.textContent).not.toContain("You can only look");
    const loads = mocks.initDraw.mock.calls.length;

    await show(ORDINARY, { id: 1, role: "VIEWER", canEdit: false });
    expect($('[role="status"]')!.textContent).toContain("You can only look at this board");
    for (const label of ["Undo", "Redo", "Upload an image", "Icons", "Slides"]) expect([label, $(`button[aria-label="${label}"]`)]).toEqual([label, null]);
    expect($('[aria-label="AI Assistant"]')).not.toBeNull();
    expect([mocks.codeProps.readOnly, mocks.notesProps.readOnly]).toEqual([true, true]);
    // What the server refused goes away
    expect(mocks.initDraw).toHaveBeenCalledTimes(loads + 1);

    await show(ORDINARY, editor);
    expect($('[aria-label="Undo"]')).not.toBeNull();
    expect([mocks.codeProps.readOnly, mocks.notesProps.readOnly]).toEqual([false, false]);
});

it("a shared practice for looking does not say that the work is finished", async () => {
    await open("");
    await show(interview({ mode: "solo", role: "VIEWER", track: "LLD", problemId: "parking-lot" }), { id: 1, role: "VIEWER", canEdit: false });
    expect(box.textContent).toContain("You can only look at this board");
    expect(box.textContent).not.toContain("can no longer be changed");
});

it("the Share window is for boards and practice, not for company interviews or guests", async () => {
    await open("");
    const shares = async (status: InterviewStatus, role?: RoomAccessMessage["role"]) => {
        await show(status, role && { id: 1, role, canEdit: role !== "VIEWER" });
        return $("nav")!.dataset.share;
    };
    for (const role of ["OWNER", "EDITOR", "VIEWER"] as const) expect(await shares(ORDINARY, role)).toBe("window");
    expect(await shares(interview({ mode: "solo" }), "OWNER")).toBe("window");
    expect(await shares(ORDINARY, "GUEST")).toBe("address");
    expect(await shares(ORDINARY)).toBe("address");
    for (const role of ["OWNER", "INTERVIEWER", "CANDIDATE"] as const) expect(await shares(interview({ role }), role)).toBe("address");
});

it("switching keeps the board, the notes and the code, and remembers the tab", async () => {
    await open("?x=1");
    await press("DSA");
    expect([view(), tabs(), window.location.search]).toEqual(["both", "Problem* Notes Code", "?x=1&screen=dsa"]);
    const typed = { notes: $<HTMLTextAreaElement>('[aria-label="fake notes"]')!, code: $<HTMLTextAreaElement>('[aria-label="fake code"]')! };
    typed.notes.value = "a"; typed.code.value = "b";
    expect(mocks.codeProps.outline).toBeUndefined();
    await press("Code");

    await press("LLD");
    expect(tabs()).toBe("Problem* Notes Code");
    expect(mocks.codeProps.outline).toBeTypeOf("function");
    await press("HLD");
    expect(tabs()).toBe("Problem* Notes");
    await press("Board");
    expect([view(), window.location.search]).toEqual(["canvas", "?x=1"]);
    expect(visible("fake code")).toBe(false);
    await press("DSA");
    expect(tabs()).toBe("Problem Notes Code*");
    expect(visible("fake code")).toBe(true);

    expect($('[aria-label="fake notes"]')).toBe(typed.notes);
    expect($('[aria-label="fake code"]')).toBe(typed.code);
    expect(mocks.mounts).toEqual({ code: 1, notes: 1 });
    expect(mocks.initDraw).toHaveBeenCalledTimes(1);
});

it("keeps the problem in the address, one for each screen", async () => {
    await open("?screen=lld&problemId=elevator");
    expect(box.textContent).toContain("Design an Elevator System");
    await press("DSA");
    expect(box.textContent).toContain("use Run with your own input");
    const picker = $<HTMLSelectElement>('select[aria-label="Problem"]')!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(picker, "two-sum");
        picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(window.location.search).toBe("?screen=dsa&problemId=two-sum");
    expect(box.textContent).toContain("nums = [4, 9, 1, 6], target = 7");
    expect(box.textContent).toContain("You only fill in what is asked for");
    await press("LLD");
    expect(window.location.search).toBe("?screen=lld&problemId=elevator");
});

/** Chooses in the list of problems. */
const pick = async (id: string) => {
    const picker = $<HTMLSelectElement>('select[aria-label="Problem"]')!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(picker, id);
        picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
};

it("an interviewer shows a problem to the candidate, and it is not in the address", async () => {
    const status = interview({}), patch = vi.fn();
    const saved = { screen: "dsa", problemId: "two-sum" };
    const fetched = vi.fn(async (..._: [string, RequestInit]) => new Response(JSON.stringify({ interview: { shownProblem: saved } }), { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    await open("?screen=dsa&problemId=valid-brackets", { ...status, patch } as InterviewStatus);
    // What an old address says is only for ordinary rooms
    expect($<HTMLSelectElement>('select[aria-label="Problem"]')!.value).toBe("");
    await pick("two-sum");
    expect(patch).toHaveBeenCalledWith({ shownProblem: saved });
    const [url, init] = fetched.mock.calls.find(([url]) => url.includes("shown-problem"))!;
    expect(url).toContain("/interviews/1/shown-problem");
    expect(JSON.parse(init.body as string)).toEqual({ shown: saved });

    await show(interview({ shownProblem: { screen: "dsa", problemId: "two-sum" } }));
    expect(box.textContent).toContain("nums = [4, 9, 1, 6], target = 7");
    await press("LLD");
    await press("DSA");
    expect(window.location.search).toBe("?screen=dsa");
    expect(box.textContent).toContain("The candidate sees the problem you choose here.");
    vi.unstubAllGlobals();
});

it("says so when the candidate does not get the problem", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"message":"This interview already has a question"}', { status: 409 })));
    const patch = vi.fn();
    await open("?screen=dsa", { ...interview({}), patch } as InterviewStatus);
    await pick("two-sum");
    await vi.waitFor(() => expect(patch).toHaveBeenLastCalledWith({ shownProblem: null }));
    expect($('[role="alert"]')!.textContent).toContain("The candidate does not see this problem.");
    vi.unstubAllGlobals();
});

it("a candidate is taken to the problem that the interviewer shows, without a list", async () => {
    await open("", interview({ role: "CANDIDATE" }));
    expect(view()).toBe("canvas");
    await show(interview({ role: "CANDIDATE", shownProblem: { screen: "dsa", problemId: "two-sum" } }));
    expect(tabs()).toBe("Problem* Notes Code");
    expect(view()).toBe("both");
    expect(box.textContent).toContain("nums = [4, 9, 1, 6], target = 7");
    expect($('select[aria-label="Problem"]')).toBeNull();
    expect(mocks.codeProps.run).toMatchObject({ problemId: "two-sum" });
    expect(window.location.search).toBe("?screen=dsa");
    // They may look elsewhere, until the next problem comes
    await press("Board");
    await show(interview({ role: "CANDIDATE", shownProblem: { screen: "lld", problemId: "elevator" } }));
    expect(tabs()).toBe("Problem* Notes Code");
    expect(window.location.search).toBe("?screen=lld");
    await show(interview({ role: "CANDIDATE", shownProblem: null }));
    expect(tabs()).toBe("Notes* Code");
});

it("practice keeps the problem in the address", async () => {
    await open("?screen=dsa", interview({ mode: "solo" }));
    await pick("valid-brackets");
    expect(window.location.search).toBe("?screen=dsa&problemId=valid-brackets");
});

it("opens an old practice link on the HLD screen, and writes nothing into the notes", async () => {
    await open("?problemId=tinyurl");
    expect([view(), tabs()]).toEqual(["both", "Problem* Notes"]);
    expect(box.textContent).toContain("Design a URL Shortener");
    expect(mocks.notesProps.problemId).toBeUndefined();
});

it("the keys follow the screen", async () => {
    await open("");
    await alt(1); await alt(3);
    expect(view()).toBe("canvas");
    await alt(2);
    expect(view()).toBe("both");
    await press("DSA");
    await alt(3);
    expect(tabs()).toBe("Problem Notes Code*");
    await alt(4);
    expect(view()).toBe("canvas");
    await alt(1);
    expect([view(), tabs()]).toEqual(["both", "Problem* Notes Code"]);
});

it("offers the AI only where it fits, and tells it instead of removing it", async () => {
    await open("");
    const seen = [];
    for (const name of ["HLD", "LLD", "DSA", "Board"]) {
        await press(name);
        seen.push($("[data-ai]")!.dataset.ai);
    }
    expect(seen).toEqual(["true", "true", "false", "true"]);
});

it("gives the AI a small picture of the board that is open", async () => {
    await open("");
    // The board is still loading
    expect(await mocks.ai.getPicture!()).toBeNull();
    const picture = new Blob(["jpeg"]);
    mocks.initDraw.mockResolvedValue(new Proxy({}, { get: (_, key) => key === "then" ? undefined : key === "shapes" ? () => [] : key === "smallPicture" ? async () => picture : () => { } }));
    await act(async () => root.render(<i />));
    await show();
    expect(await mocks.ai.getPicture!()).toBe(picture);
});

/** What the AI interviewer would get now. */
const work = () => mocks.ai.getWork!();

it("gives the AI the work in the room, and keeps talking about the design that was open last", async () => {
    await open("");
    expect(work()).toEqual({ round: null, stage: null, notes: null, code: "", openFile: null, problem: null, shapes: [], version: 0 });
    await open("?screen=lld&problemId=elevator");
    await act(async () => root.render(<i />));
    await show();
    expect(work()).toMatchObject({ round: "lld", problem: { id: "elevator", text: expect.stringContaining("Design an Elevator System"), added: "" } });

    const shapes = [{ type: "rect", id: "a", x: 0, y: 0, width: 9, height: 9 }], getWork = mocks.ai.getWork;
    await act(async () => {
        mocks.initDraw.mock.lastCall![9].onShapes(shapes);
        (mocks.notesProps.onText as (text: string) => void)("Read heavy");
        (mocks.codeProps.onCodeChange as (text: string) => void)("// File: A.java\nclass A {}");
        (mocks.codeProps.onFileChange as (file: object | null) => void)({ name: "A.java", language: "java", text: "class A {}" });
    });
    expect(work()).toMatchObject({ version: 1, notes: "Read heavy", code: "// File: A.java\nclass A {}", openFile: "A.java" });
    expect(work().shapes).toBe(shapes);
    // Always the same function, so a running call does not begin again
    expect(mocks.ai.getWork).toBe(getWork);

    for (const elsewhere of ["Board", "DSA"]) {
        await press(elsewhere);
        expect(work()).toMatchObject({ round: "lld", problem: { id: "elevator" } });
    }
    await press("HLD");
    expect(work()).toMatchObject({ round: "hld", problem: null });
});

it("in an interview only the candidate's work goes to the AI, with the stage and the problem that is shown", async () => {
    await open("");
    for (const role of ["OWNER", "INTERVIEWER"] as const) {
        await show(interview({ role }));
        expect(mocks.ai.getWork).toBeUndefined();
    }
    await act(async () => root.render(<i />));
    await show(interview({ role: "CANDIDATE", stage: "CODE" }));
    expect(work()).toMatchObject({ round: null, stage: { name: null, stageEndsAt: null, pausedSeconds: null }, problem: null });
    await show(interview({ role: "CANDIDATE", shownProblem: { screen: "dsa", problemId: "two-sum" } }));
    expect(work()).toMatchObject({ round: null, problem: { id: "two-sum", text: expect.stringContaining("nums = [4, 9, 1, 6], target = 7") } });
    // The AI goes on with the last one
    await show(interview({ role: "CANDIDATE", shownProblem: null }));
    expect(work().problem).toMatchObject({ id: "two-sum" });

    await act(async () => root.render(<i />));
    await show(interview({ role: "CANDIDATE", track: "HLD", problemId: "tinyurl", stage: "DIAGRAM", stageEndsAt: "2026-01-01T00:10:00Z", followUps: ["Also private links"] }));
    expect(work()).toMatchObject({ round: null, stage: { name: "Architecture", stageEndsAt: "2026-01-01T00:10:00Z" }, problem: { id: "tinyurl", added: "Also private links" } });
    await show(interview({ mode: "solo", track: "LLD", problemId: "elevator" }));
    expect(work()).toMatchObject({ round: null, stage: { name: "Clarify" }, problem: { id: "elevator" } });
});

it("no switch before the server has said what kind of room it is", async () => {
    await open("", { ...ORDINARY, refused: false });
    expect(switcher()).toBeNull();
    await show();
    expect(switcher()).not.toBeNull();
});

it("interviews with a round have no switch and ignore the address", async () => {
    await open("?screen=dsa", interview({ track: "LLD", problemId: "elevator" }));
    expect(switcher()).toBeNull();
    expect([view(), tabs(), $("nav")!.dataset.text]).toEqual(["both", "Brief* Notes Code", "Text"]);
    expect(mocks.notesProps.problemId).toBeUndefined();
    await press("Code");
    await show(interview({ track: "HLD", problemId: "tinyurl" }));
    expect(visible("fake notes")).toBe(true);
    expect([tabs(), $("nav")!.dataset.text]).toEqual(["", "Notes"]);
    expect(mocks.notesProps).toMatchObject({ problemId: "tinyurl", tabbed: false });
});

it("a candidate can switch the screen, but gets no list of problems", async () => {
    await open("?screen=dsa&problemId=two-sum", interview({ role: "CANDIDATE" }));
    expect(switcher()).not.toBeNull();
    expect(tabs()).toBe("Notes* Code");
    expect($('[aria-label="Problem"]')).toBeNull();
    expect(mocks.codeProps.run).toMatchObject({ problemId: null });
    await press("HLD");
    expect($('[aria-label="Problem"]')).toBeNull();
    expect($('[aria-label="fake notes"]')).not.toBeNull();

    await open("?screen=dsa", interview({ role: "INTERVIEWER" }));
    expect($('[aria-label="Problem"]')).not.toBeNull();
});

it("a candidate who waits sees only that, with or without a round", async () => {
    for (const track of [null, "LLD"] as const) {
        await open("?screen=lld", interview({ track, role: "CANDIDATE", startedAt: null }));
        expect(switcher()).toBeNull();
        expect(view()).toBe("both");
        expect(box.textContent).toContain("Your interviewer will start soon");
        expect($("textarea")).toBeNull();
    }
});

it("tells a candidate who waits what is planned", async () => {
    const startsAt = "2030-01-01T10:00:00Z";
    await open("", interview({ role: "CANDIDATE", startedAt: null, title: "Backend round", startsAt, roundMinutes: 45 }));
    expect(box.textContent).toContain("Backend round");
    expect(box.textContent).toContain(`Planned for ${formatDate(startsAt)}, 45 minutes.`);
    expect(box.textContent).toContain("Keep this tab open.");
});

it("tells a candidate who waits that it was cancelled", async () => {
    await open("", interview({ role: "CANDIDATE", startedAt: null, title: "Backend round", startsAt: "2030-01-01T10:00:00Z", cancelledAt: "2026-01-01T00:00:00Z" }));
    expect(box.textContent).toContain("This interview was cancelled");
    expect(box.textContent).not.toContain("will start soon");
    expect(box.textContent).not.toContain("Planned for");
    expect($("textarea")).toBeNull();
});

it("choosing the question in the room moves everyone to the interview, without a restart", async () => {
    await open("", interview({}));
    expect(switcher()).not.toBeNull();
    expect($("[data-tools]")!.dataset.tools).toBe("true");
    await press("LLD");
    await press("Code");
    const code = $('[aria-label="fake code"]');
    await show(interview({ track: "LLD", problemId: "elevator" }));
    expect(switcher()).toBeNull();
    expect(tabs()).toBe("Brief* Notes Code");
    expect($('[aria-label="fake code"]')).toBe(code);
    expect(mocks.mounts).toEqual({ code: 1, notes: 1 });
    expect(mocks.initDraw).toHaveBeenCalledTimes(1);
});

const pickFile = (size: number, name = "photo.png", type = "image/png") => act(async () => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementationOnce(function (this: HTMLInputElement) {
        Object.defineProperty(this, "files", { value: [file] });
        this.onchange!(new Event("change"));
    });
    $('[aria-label="Upload an image"]')!.click();
});
/** A board that takes pictures, and a browser that can read them. `answer` is what the server and the store say. */
function withPictures(answer: (url: string, init: RequestInit) => unknown) {
    const insertImage = vi.fn((..._: unknown[]) => true);
    mocks.initDraw.mockResolvedValue(new Proxy({}, {
        get: (_, key) => key === "then" ? undefined : key === "shapes" ? () => [] : key === "camera" ? { x: 0, y: 0, scale: 1 } : key === "insertImage" ? insertImage
            : key === "picture" ? async () => ({ address: "data:,", missing: 2 }) : () => { },
    }));
    vi.stubGlobal("Image", class { onload?: () => void; onerror?: () => void; width = 1000; height = 500; set src(url: string) { queueMicrotask(() => url.includes("broken") ? this.onerror?.() : this.onload?.()); } });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (file: File) => `blob:${file.name}`, revokeObjectURL: () => { } }));
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => answer(String(url), init)));
    return insertImage;
}
const says = (status: number, body: object = {}) => ({ ok: status < 300, status, json: async () => body });
const PICTURE = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const alerts = () => [...box.querySelectorAll('[role="alert"]')].map((n) => n.textContent);

it("sends a picture away first, and then puts only its name on the board", async () => {
    let arrived = () => { };
    const insertImage = withPictures((url) => url.endsWith("/pictures/1") ? says(200, { upload: { picture: PICTURE, url: "https://store.test/put" } })
        : new Promise((resolve) => { arrived = () => resolve(says(200)); }));
    await open("");
    await pickFile(5);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(box.textContent).toContain("Adding photo.png…");
    expect(insertImage).not.toHaveBeenCalled();
    await act(async () => arrived());
    await vi.waitFor(() => expect(insertImage).toHaveBeenCalledTimes(1));
    // In the middle of a view of 1000 by 800, and smaller than it was
    expect(insertImage.mock.calls[0]).toEqual([{ stored: PICTURE, file: expect.any(File) }, expect.any(Number), expect.any(Number), 500, 250]);
    await act(async () => { });
    expect(box.textContent).not.toContain("Adding photo.png");
    expect(alerts()).toEqual([]);
});

it("puts the picture itself on the board when the server has no store", async () => {
    const insertImage = withPictures(() => says(200, { upload: null }));
    await open("");
    await pickFile(5);
    await vi.waitFor(() => expect(insertImage).toHaveBeenCalledTimes(1));
    expect(insertImage.mock.calls[0]![0]).toEqual({ data: "data:image/png;base64,eA==" });
    expect(fetch).toHaveBeenCalledTimes(1);
});

it("a picture that could not be sent is not lost without a word", async () => {
    let works = false;
    const insertImage = withPictures((url) => url.endsWith("/pictures/1") ? says(200, { upload: { picture: PICTURE, url: "https://store.test/put" } }) : says(works ? 200 : 403));
    await open("");
    await pickFile(5);
    await vi.waitFor(() => expect(alerts()[0]).toContain("photo.png is not on the board. The picture could not be sent."));
    expect(insertImage).not.toHaveBeenCalled();
    works = true;
    await press("Try again");
    await vi.waitFor(() => expect(insertImage).toHaveBeenCalledTimes(1));
    await act(async () => { });
    expect(alerts()).toEqual([]);
});

it("says so when the board was locked meanwhile, or the file is no picture", async () => {
    const insertImage = withPictures(() => says(200, { upload: null }));
    insertImage.mockReturnValue(false);
    await open("");
    await pickFile(5);
    await vi.waitFor(() => expect(alerts()[0]).toContain("The board cannot be changed now."));
    await press("Close");
    await pickFile(5, "broken.png");
    await vi.waitFor(() => expect(alerts()[0]).toContain("broken.png is not on the board. This file could not be read as a picture."));
});

it("says when pictures are missing in an export", async () => {
    withPictures(() => says(200));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => { });
    await open("");
    await act(async () => $('[title="Export Canvas"]')!.click());
    await act(async () => [...document.querySelectorAll("button")].find((b) => /png/i.test(b.textContent ?? ""))!.click());
    expect(alerts()[0]).toContain("2 pictures on the board could not be loaded");
});

it("says that a picture is too large instead of sending it", async () => {
    const insertImage = withPictures(() => says(200, { upload: null }));
    await open("");
    await pickFile(MAX_PICTURE_BYTES + 1);
    expect($('[role="alert"]')!.textContent).toContain("This picture is too large. The largest is 24 MB.");
    expect(fetch).not.toHaveBeenCalled();
    await press("Close");
    expect($('[role="alert"]')).toBeNull();

    await pickFile(MAX_PICTURE_BYTES + 1);
    await pickFile(MAX_PICTURE_BYTES);
    expect($('[role="alert"]')).toBeNull();
    await vi.waitFor(() => expect(insertImage).toHaveBeenCalledTimes(1));
});

it("the call stays in reach in call view, and the chat does not", async () => {
    await open("", interview({ role: "CANDIDATE", track: "LLD" }));
    expect($("#room")!.dataset.theme).toBe("light");
    expect($("[data-call]")).not.toBeNull();
    expect($('[title="Toggle Room Chat"]')).toBeNull();
});

it("hides the assistant from a candidate, also when the AI interviewer is on", async () => {
    const assistant = () => $('[aria-label="AI Assistant"]');
    localStorage.setItem("qd-call-view", JSON.stringify({ on: false }));
    await open("", interview({ role: "CANDIDATE", track: "HLD", aiEnabled: true }));
    expect(assistant()).toBeNull();
    await show(interview({ role: "OWNER", track: "HLD", aiEnabled: true }));
    expect(assistant()).not.toBeNull();
    await show(interview({ role: "OWNER", track: "HLD", mode: "solo" }));
    expect(assistant()).not.toBeNull();
});

it("puts the brief of a company interview into the notes only after the start, when the question is final", async () => {
    const hld = { track: "HLD", problemId: "tinyurl" } as const;
    // The socket has said it started, but this tab may still have an older question
    await open("", interview({ ...hld, startedAt: null }));
    await act(async () => {
        const state = { type: "interview_state", stage: "CLARIFY", startedAt: "2026-01-01T00:00:00Z", endedAt: null, stageEndsAt: null, pausedSeconds: null, aiEnabled: false, revealedHints: 0, serverNow: "2026-01-01T00:00:00Z" };
        socket.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(state) }));
    });
    expect(mocks.notesProps.problemId).toBeUndefined();
    await show(interview({ ...hld, problemId: "instagram" }));
    expect(mocks.notesProps.problemId).toBe("instagram");
    await show(interview({ ...hld, mode: "solo", startedAt: null }));
    expect(mocks.notesProps.problemId).toBe("tinyurl");
});

it("marks solved problems and saves Submit in an ordinary room, and does neither in an interview", async () => {
    const sent: [string, string, unknown][] = [];
    const row = { problemId: "two-sum", triedAt: "2026-01-01", solvedAt: "2026-01-01", language: "java", roomId: 1 };
    vi.stubGlobal("fetch", async (url: string, { method, body }: RequestInit) => {
        if (url.includes("/dsa/")) sent.push([method!, url.slice(url.indexOf("/dsa/")), body && JSON.parse(body as string)]);
        return Response.json({ progress: method === "PUT" ? { ...row, problemId: "three-sum", solvedAt: null } : [row] });
    });
    const run = () => mocks.codeProps.run as { onSubmitted?: (id: string, result: unknown) => Promise<boolean> };
    const label = (id: string) => $(`option[value="${id}"]`)!.textContent;

    await open("?screen=dsa", interview({}));
    expect([sent, run().onSubmitted, label("two-sum")]).toEqual([[], undefined, "Two Sum"]);
    await show();
    expect([label("two-sum"), label("three-sum")]).toEqual(["Two Sum ✓", "3Sum"]);
    await act(async () => { expect(await run().onSubmitted!("three-sum", { solved: false, language: "java" })).toBe(true); });
    expect(label("three-sum")).toBe("3Sum (tried)");
    expect(sent).toEqual([["GET", "/dsa/progress", undefined], ["PUT", "/dsa/progress/three-sum", { room: "1", result: { solved: false, language: "java", day: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) } }]]);
});

describe("the AI interviewer", () => {
    const T = "2026-01-01T00:00:00Z", twoSum = { screen: "dsa", problemId: "two-sum" } as const;
    const runs = () => mocks.ai.interview!.runs, joins = () => mocks.ai.interview!.joins;
    /** A room that keeps what this window changes, like useInterviewStatus. */
    const enter = async (change: Partial<LiveInterview>) => {
        window.history.replaceState(null, "", "/canvas/1");
        let kept = change;
        const draw = () => root.render(<Canvas roomId="1" socket={socket} token="a.b.c" interviewStatus={{ ...interview(kept), patch: (more) => { kept = { ...kept, ...more }; draw(); } }} />);
        await act(async () => draw());
    };
    /** The server tells everybody in the room. */
    const says = (state: object) => act(async () => {
        const data = { type: "interview_state", stage: "CLARIFY", startedAt: T, endedAt: null, stageEndsAt: null, pausedSeconds: null, aiEnabled: true, aiPaused: false, revealedHints: 0, serverNow: T, ...state };
        socket.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) }));
    });
    const showTwoSum = () => act(async () => {
        const picker = $<HTMLSelectElement>('select[aria-label="Problem"]')!;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(picker, "two-sum");
        picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    beforeEach(() => {
        Object.assign(socket, { readyState: WebSocket.OPEN });
        vi.stubGlobal("confirm", () => true);
    });
    afterEach(() => { Object.assign(socket, { readyState: 0 }); });

    it("runs only between start and Finish, for everybody, and practice does not ask", async () => {
        await open("");
        const seen = async (change: Partial<LiveInterview>) => {
            // The socket has not answered yet, so the page starts from what came over HTTP
            await act(async () => root.render(<i />));
            await show(interview({ track: "HLD", aiEnabled: true, ...change }));
            return mocks.ai.interview;
        };
        for (const role of ["OWNER", "INTERVIEWER", "CANDIDATE"] as const) {
            expect(await seen({ role })).toMatchObject({ role: role === "CANDIDATE" ? "candidate" : "interviewer", runs: true, joins: false });
            expect(await seen({ role, aiEnabled: false })).toMatchObject({ runs: false });
            expect(await seen({ role, startedAt: null })).toMatchObject({ runs: false });
            expect(await seen({ role, endedAt: "2026-01-01T01:00:00Z" })).toMatchObject({ runs: false });
        }
        expect(await seen({ mode: "solo", aiEnabled: false, startedAt: null })).toBeUndefined();
    });

    it("waits for a problem, and goes on when that is taken away", async () => {
        await open("", interview({ aiEnabled: true }));
        const seen = [runs()];
        for (const change of [{ shownProblem: twoSum }, {}, { aiEnabled: false }, {}]) {
            await show(interview({ aiEnabled: true, ...change }));
            seen.push(runs());
        }
        expect(seen).toEqual([false, true, true, false, false]);
    });

    it("comes to the window that started the interview, once the server has saved that", async () => {
        await enter({ track: "HLD", problemId: "tinyurl", aiEnabled: true, startedAt: null });
        await press("Start interview");
        expect(box.textContent).not.toContain("Start interview");
        expect([runs(), joins()]).toEqual([false, false]);
        await says({});
        expect([runs(), joins()]).toEqual([true, true]);
        await act(async () => mocks.ai.interview!.onJoined());
        expect([runs(), joins()]).toEqual([true, false]);

        // Finished here, and opened again by another interviewer
        await says({ stage: "EXTEND" });
        await press("Finish");
        expect(runs()).toBe(false);
        await says({ stage: "DONE", endedAt: T });
        await says({ stage: "EXTEND" });
        expect([runs(), joins()]).toEqual([true, false]);
    });

    it("does not come by itself after a start in another window, or a press while the room was offline", async () => {
        await enter({ track: "HLD", problemId: "tinyurl", aiEnabled: true, startedAt: null });
        Object.assign(socket, { readyState: WebSocket.CLOSED });
        await press("Start interview");
        await says({});
        expect([runs(), joins()]).toEqual([true, false]);
    });

    it("comes to the window that showed the first problem, but not when the server did not save it", async () => {
        let answer = (_: Response) => { };
        vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { answer = resolve; })));
        await enter({ aiEnabled: true, startedAt: null });
        // Not the last thing that is missing
        await press("Start interview");
        await says({});
        expect(runs()).toBe(false);
        await press("DSA");
        await showTwoSum();
        expect(runs()).toBe(false);
        await act(async () => answer(new Response('{"message":"No"}', { status: 500 })));
        await vi.waitFor(() => expect(box.textContent).toContain("The candidate does not see this problem."));
        expect([runs(), joins()]).toEqual([false, false]);

        await showTwoSum();
        await act(async () => answer(new Response(JSON.stringify({ interview: { shownProblem: twoSum } }))));
        await vi.waitFor(() => expect(runs()).toBe(true));
        expect(joins()).toBe(true);
    });

    it("comes again after off and on, also when the socket is slow", async () => {
        await enter({ track: "HLD", problemId: "tinyurl", aiEnabled: true });
        await says({});
        expect([runs(), joins()]).toEqual([true, false]);
        await act(async () => mocks.tools.patch({ aiEnabled: false, aiPaused: false }));
        expect(runs()).toBe(false);
        await act(async () => mocks.tools.patch({ aiEnabled: true, aiPaused: false }));
        expect([runs(), joins()]).toEqual([true, true]);
    });

    it("is paused for everybody", async () => {
        await enter({ track: "HLD", problemId: "tinyurl", aiEnabled: true, aiPaused: false });
        expect(mocks.ai.interview!.isPaused).toBe(false);
        vi.mocked(socket.send).mockClear();
        await act(async () => mocks.ai.interview!.onPause(true));
        expect(mocks.ai.interview!.isPaused).toBe(true);
        expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: "interview_refresh", roomId: "1" }));
        await says({ aiPaused: false });
        expect(mocks.ai.interview!.isPaused).toBe(false);
    });
});
