// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("axios", () => ({ default: http }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "jwt" }) }));

import { DocumentEditor } from "./DocumentEditor";

let root: Root, box: HTMLElement, server: string;
type Props = React.ComponentProps<typeof DocumentEditor>;
const show = (props: Partial<Props> = {}) => act(async () => root.render(<DocumentEditor roomId="1" {...props} />));
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const notes = () => box.querySelector<HTMLElement>('[role="textbox"]')!;
const type = (html: string) => act(async () => {
    notes().innerHTML = html;
    notes().dispatchEvent(new Event("input", { bubbles: true }));
});
/** Holds back the next answer, which has what the server has now. */
const holdGet = () => {
    let release = () => { };
    const document = server;
    http.get.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ data: { document } }); }));
    return () => act(async () => release());
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    server = "<p>saved</p>";
    http.get.mockImplementation(async () => ({ data: { document: server } }));
    http.put.mockImplementation(async (_: string, body: { document: string }) => { server = body.document; });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

it("cannot be typed in before the saved notes are there, because that would replace them", async () => {
    const release = holdGet();
    await show();
    expect(notes().getAttribute("contenteditable")).toBe("false");
    await release();
    expect(notes().getAttribute("contenteditable")).toBe("true");
    expect(notes().innerHTML).toBe("<p>saved</p>");
});

it("saves what was typed, and shows what others typed", async () => {
    await show();
    await type("<p>mine</p>");
    await wait(1000);
    expect(server).toBe("<p>mine</p>");
    server = "<p>theirs</p>";
    await wait(2500);
    expect(notes().innerHTML).toBe("<p>theirs</p>");
});

it("saves again by itself when the server was away, but not what it refused", async () => {
    await show();
    http.put.mockRejectedValueOnce(new Error("away")).mockRejectedValueOnce({ response: { status: 500 } });
    await type("<p>mine</p>");
    await wait(1000);
    expect(server).toBe("<p>saved</p>");
    await wait(6_000);
    await wait(6_000);
    expect(server).toBe("<p>mine</p>");
    http.put.mockClear();
    http.put.mockRejectedValue({ response: { status: 403 } });
    await type("<p>more</p>");
    await wait(30_000);
    expect(http.put).toHaveBeenCalledTimes(1);
});

it.each([0, 1200])("keeps what was typed while an older answer was on its way, %i ms later", async (late) => {
    await show();
    server = "<p>theirs</p>";
    const release = holdGet();
    await wait(2500);
    await type("<p>mine</p>");
    await wait(late); // 1200 is after it was saved
    await release();
    expect(notes().innerHTML).toBe("<p>mine</p>");
    await wait(5000);
    expect(server).toBe("<p>mine</p>");
    expect(notes().innerHTML).toBe("<p>mine</p>");
});

it("keeps what was typed while the save before it was on its way", async () => {
    await show();
    let finish = () => { };
    http.put.mockImplementationOnce((_, body) => new Promise<void>((resolve) => { finish = () => { server = body.document; resolve(); }; }));
    await type("<p>a</p>");
    await wait(1000);
    await type("<p>ab</p>");
    await act(async () => finish());
    await wait(500);
    expect(notes().innerHTML).toBe("<p>ab</p>");
    await wait(500);
    expect(server).toBe("<p>ab</p>");
});

it("adds the brief of an interview without losing what was typed a moment before", async () => {
    await show();
    await type("<p>mine</p>");
    await show({ problemId: "tinyurl" });
    expect(notes().innerHTML).toBe("<p>mine</p>");
    await wait(5000);
    expect(server).toContain("Design a URL Shortener");
    expect(server).toContain("<p>mine</p>");
    expect(notes().textContent).toContain("mine");
});

it("does not write a brief because of the address", async () => {
    window.history.replaceState(null, "", "/canvas/1?problemId=tinyurl");
    await show();
    await wait(5000);
    expect(http.put).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/");
});

it("leaves a brief that is already in the notes alone", async () => {
    server = '<div contenteditable="false">Old brief</div><p>notes</p>';
    await show({ tabbed: true });
    await show({ problemId: "tinyurl" });
    await wait(5000);
    expect(http.put).not.toHaveBeenCalled();
    expect(notes().textContent).toBe("Old briefnotes");
});

it("does not bring back a brief that the server removed", async () => {
    server = '<div contenteditable="false">Old brief</div><p>notes</p>';
    await show();
    server = "<p>notes</p>";
    await wait(5000);
    expect(notes().innerHTML).toBe("<p>notes</p>");
    expect(http.put).not.toHaveBeenCalled();
});

it("tells the text of the notes once they are there, and half a second after the last change, also while they are hidden", async () => {
    server = "<h3>Load</h3><ul><li>Read heavy</li></ul>";
    const onText = vi.fn(), release = holdGet();
    await show({ onText });
    box.hidden = true;
    await wait(1000);
    expect(onText).not.toHaveBeenCalled();
    await release();
    await wait(500);
    expect(onText.mock.calls).toEqual([["Load\n- Read heavy"]]);

    await type("<div>Read</div>");
    await wait(400);
    await type("<div>Read</div><div>Write</div>");
    await wait(400);
    expect(onText).toHaveBeenCalledTimes(1);
    await wait(100);
    expect(onText.mock.calls.slice(1)).toEqual([["Read\nWrite"]]);
    await wait(1000); // it is saved
    server = "<p>theirs</p>";
    await wait(2500);
    await wait(500);
    expect(onText.mock.calls.slice(2)).toEqual([["theirs"]]);
});

it("empty notes under a brief have no text", async () => {
    server = "";
    const onText = vi.fn();
    await show({ problemId: "tinyurl", onText });
    await wait(500);
    expect(notes().textContent).toContain("Design a URL Shortener");
    expect(onText.mock.calls).toEqual([[""]]);
});
