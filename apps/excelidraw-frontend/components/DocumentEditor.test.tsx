// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("axios", () => ({ default: http }));
vi.mock("@clerk/nextjs", () => { const getToken = async () => "jwt"; return { useAuth: () => ({ getToken }) }; });
import { DocumentEditor } from "./DocumentEditor";

let root: Root, box: HTMLElement;
const onText = vi.fn();
const show = (problemId?: string) => act(async () => root.render(<div hidden><DocumentEditor roomId="1" problemId={problemId} onText={onText} /></div>));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const notes = () => box.querySelector<HTMLElement>('[role="textbox"]')!;
const type = (html: string) => act(async () => {
    notes().innerHTML = html;
    notes().dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    http.put.mockResolvedValue({});
    http.get.mockResolvedValue({ data: { document: "<h3>Load</h3><ul><li>Read heavy</li></ul>" } });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("tells the text of the notes once they are there, and half a second after the last change, also while they are hidden", async () => {
    let answer = (_: unknown) => { };
    http.get.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    await show();
    await pass(1_000);
    expect(onText).not.toHaveBeenCalled();
    await act(async () => answer({ data: { document: "<h3>Load</h3><ul><li>Read heavy</li></ul>" } }));
    await pass(500);
    expect(onText.mock.calls).toEqual([["Load\n- Read heavy"]]);

    await type("<div>Read</div>");
    await pass(400);
    await type("<div>Read</div><div>Write</div>");
    await pass(400);
    expect(onText).toHaveBeenCalledTimes(1);
    await pass(100);
    expect(onText).toHaveBeenLastCalledWith("Read\nWrite");
    expect(onText).toHaveBeenCalledTimes(2);
});

it("empty notes with a problem card have no text", async () => {
    http.get.mockResolvedValue({ data: { document: "" } });
    await show("tinyurl");
    await pass(500);
    expect(notes().textContent).toContain("Design a URL Shortener");
    expect(onText.mock.calls).toEqual([[""]]);
});
