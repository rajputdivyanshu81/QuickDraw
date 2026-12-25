// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDsaProgress } from "@/hooks/useDsaProgress";
import { InterviewApiError, type InterviewsApi } from "@/lib/interviews-api";

let hook: ReturnType<typeof useDsaProgress>, root: Root;
const save = vi.fn();
const api = { dsaProgress: async () => ({ progress: [], days: [] }), saveDsaProgress: save } as unknown as InterviewsApi;
function Probe() { hook = useDsaProgress(api, "7", true); return null; }

beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers({ now: new Date(2026, 11, 25, 23, 30) });
    root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Probe />));
});
afterEach(() => { act(() => root.unmount()); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const submit = async (code: string) => {
    let saved: boolean | undefined;
    await act(async () => {
        const wait = hook.save("two-sum", { solved: true, language: "python", submission: { code, passed: 7, total: 7 } }).then((s) => { saved = s; });
        await vi.advanceTimersByTimeAsync(5_000);
        await wait;
    });
    return saved;
};
const done = { progress: { problemId: "two-sum", triedAt: "x", solvedAt: "x", language: "python", roomId: 7 } };

it("sends the same answer again when none came back", async () => {
    save.mockRejectedValueOnce(new InterviewApiError(0, "offline")).mockResolvedValueOnce(done);
    expect(await submit("a")).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    expect(save.mock.calls[0]![1]).toMatchObject({ room: "7", result: { day: "2026-12-25", submission: { code: "a", id: expect.stringMatching(/^[0-9a-f-]{36}$/) } } });
    expect([hook.markOf("two-sum"), hook.saves]).toEqual(["solved", 1]);
    save.mockResolvedValueOnce(done);
    await submit("a");
    expect(save.mock.calls[2]![1].result.submission.id).not.toBe(save.mock.calls[0]![1].result.submission.id);
});

it("does not repeat what the server refused, and leaves out an answer that is too long", async () => {
    save.mockRejectedValueOnce(new InterviewApiError(409, "no"));
    expect(await submit("a")).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    save.mockResolvedValueOnce(done);
    expect(await submit("x".repeat(20_001))).toBe(true);
    expect(save.mock.calls[1]![1].result).toEqual({ solved: true, language: "python", day: "2026-12-25" });
});
