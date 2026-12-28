// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InterviewApiError } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({ api: { askAssistant: vi.fn() }, ai: null as object | null }));
vi.mock("@/hooks/useInterviews", () => ({ useInterviewsApi: () => mocks.api }));
vi.mock("@/hooks/useAiSettings", () => ({ useAiSettings: () => ({ active: mocks.ai }) }));

import { AssistantPanel } from "./AssistantPanel";

const AI = { provider: "groq", apiKey: "gsk_my-own-key", model: "m" };
let root: Root, box: HTMLElement;
const show = (props: Partial<React.ComponentProps<typeof AssistantPanel>> = {}) => act(async () => root.render(<AssistantPanel isOpen board="" onClose={() => { }} {...props} />));
const field = () => box.querySelector<HTMLInputElement>('input[aria-label="Question"]')!;
const button = (name: string) => [...box.querySelectorAll("button")].filter((b) => (b.getAttribute("aria-label") ?? b.textContent) === name).at(-1)!;
const write = (text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
});
const ask = async (text: string) => {
    await write(text);
    await act(async () => button("Ask").click());
};
const log = () => box.querySelector('[role="log"]')!;
const scrollTo = vi.fn();

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    HTMLElement.prototype.scrollTo = scrollTo as never;
    mocks.ai = AI;
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
});

it("asks with the person's key and the board, and then the field is ready for the next question", async () => {
    let answer = (_: object) => { };
    mocks.api.askAssistant.mockReturnValue(new Promise((done) => { answer = done; }));
    await show({ board: "A -> B" });
    expect(document.activeElement).toBe(field());
    expect(log().textContent).toContain("Ask about a design");
    expect(box.querySelector("form p")!.textContent).toBe("Uses your Groq key. ChangeYour question is sent with the diagrams and joined arrows on this board.");
    expect(button("Ask").disabled).toBe(true);

    await ask("What is missing?");
    expect(mocks.api.askAssistant).toHaveBeenCalledWith([{ role: "user", content: "What is missing?" }], AI, "A -> B");
    expect([field().value, field().disabled, log().querySelector('[role="status"]')!.textContent]).toEqual(["", true, "Thinking"]);
    scrollTo.mockClear();
    await act(async () => answer({ content: "A cache" }));
    expect(log().textContent).toBe("What is missing?A cacheCopy");
    expect(scrollTo).toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
});

it("sends the last ten messages along, without the ones that failed", async () => {
    await show();
    mocks.api.askAssistant.mockRejectedValueOnce(new InterviewApiError(429, "Your key reached its limit."));
    await ask("0");
    expect(log().querySelector('[role="alert"]')!.textContent).toBe("Your key reached its limit.");
    mocks.api.askAssistant.mockImplementation(async (all: { content: string }[]) => ({ content: `to ${all.at(-1)!.content}` }));
    for (let i = 1; i <= 7; i++) await ask(String(i));
    const sent = mocks.api.askAssistant.mock.calls.at(-1)![0] as { role: string; content: string }[];
    expect(sent.map((m) => m.content)).toEqual(["2", "to 2", "3", "to 3", "4", "to 4", "5", "to 5", "6", "to 6", "7"]);
    expect(sent.every((m) => Object.keys(m).join() === "role,content")).toBe(true);
});

it("copies an answer", async () => {
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    mocks.api.askAssistant.mockResolvedValue({ content: "A cache" });
    await show();
    await ask("What is missing?");
    await act(async () => button("Copy").click());
    expect(writeText).toHaveBeenCalledWith("A cache");
    expect(button("Copied")).toBeDefined();
});

it("asks for a key when there is none, and keeps what was written while it is closed", async () => {
    await show();
    await write("half a question");
    await show({ isOpen: false });
    expect(box.querySelector("aside")!.hidden).toBe(true);
    await show();
    expect(field().value).toBe("half a question");

    mocks.ai = null;
    await show({ board: "A -> B" });
    expect(box.querySelector("form p")!.textContent).toBe("The assistant uses your own AI key. Add your AI key");
    expect(box.querySelector("form a")!.getAttribute("href")).toBe("/settings");
    expect([field().disabled, button("Ask").disabled]).toEqual([true, true]);
});
