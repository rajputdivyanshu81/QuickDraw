// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InterviewApiError } from "@/lib/interviews-api";

const api = vi.hoisted(() => ({ pauseAi: vi.fn() }));
vi.mock("@/hooks/useInterviews", () => ({ useInterviewsApi: () => api }));
import { PauseAi } from "./PauseAi";

let root: Root, box: HTMLElement;
const onChange = vi.fn();
const show = (paused: boolean) => act(async () => root.render(<PauseAi roomId="7" paused={paused} onChange={onChange} />));
const button = () => box.querySelector("button")!;
const press = () => act(async () => button().click());

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); });

it("pauses the AI and lets it go on", async () => {
    await show(false);
    expect(button().textContent).toBe("Pause AI");
    api.pauseAi.mockResolvedValue({ aiPaused: true });
    await press();
    expect(api.pauseAi).toHaveBeenLastCalledWith("7", true);
    expect(onChange).toHaveBeenLastCalledWith(true);
    await show(true);
    expect(button().textContent).toBe("Go on");
    api.pauseAi.mockResolvedValue({ aiPaused: false });
    await press();
    expect(api.pauseAi).toHaveBeenLastCalledWith("7", false);
    expect(onChange).toHaveBeenLastCalledWith(false);
});

it("does not say that the AI is paused after a failure, also when the server has saved it", async () => {
    await show(false);
    api.pauseAi.mockRejectedValue(new InterviewApiError(502, "The AI may still listen. Press Pause AI again."));
    await press();
    expect(onChange).not.toHaveBeenCalled();
    expect(box.querySelector("[role=alert]")!.textContent).toBe("The AI may still listen. Press Pause AI again.");
    await show(true);
    expect(button().textContent).toBe("Pause AI");

    api.pauseAi.mockResolvedValue({ aiPaused: true });
    await press();
    expect(api.pauseAi.mock.calls).toEqual([["7", true], ["7", true]]);
    expect(button().textContent).toBe("Go on");
    expect(box.querySelector("[role=alert]")).toBeNull();
});
