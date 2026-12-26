// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { InterviewApiError } from "./interviews-api";
import { clearBrowser, collectData, tellDrawingServer } from "./account";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); sessionStorage.clear(); });

const textOf = (blob: Blob) => new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
});

function savedCode() {
    const doc = new Y.Doc(), file = new Y.Map(), text = new Y.Text();
    doc.getMap("files").set("f", file);
    file.set("name", "main.py");
    file.set("language", "python");
    file.set("text", text);
    text.insert(0, "print('mine')");
    return btoa(String.fromCharCode(...Y.encodeStateAsUpdate(doc)));
}

it("puts all parts into one valid file, with the code as text", async () => {
    const parts: Record<string, any> = {
        start: { data: { profile: [{ name: "Asha" }], questions: [] }, next: "rooms:0" },
        "rooms:0": { data: { rooms: [{ room: 1, code: savedCode() }] }, next: "rooms:1" },
        "rooms:1": { data: { rooms: [{ room: 2, code: null }, { room: 3, code: "bm90IGEgZG9jdW1lbnQ=" }] }, next: null },
    };
    const seen: number[] = [];
    const file = await collectData(async (from) => parts[from ?? "start"], (n) => seen.push(n));
    const data = JSON.parse(await textOf(file));
    expect(data).toMatchObject({ madeAt: expect.any(String), profile: [{ name: "Asha" }], questions: [] });
    expect(data.rooms).toEqual([
        { room: 1, code: [{ name: "main.py", text: "print('mine')" }] },
        { room: 2 },
        { room: 3, code: "bm90IGEgZG9jdW1lbnQ=" }, // damaged, so as it was
    ]);
    expect(seen).toEqual([1, 2, 4]);
});

it("makes no file when a part is missing", async () => {
    const load = vi.fn().mockResolvedValueOnce({ data: {}, next: "rooms:0" }).mockRejectedValueOnce(new Error("offline"));
    await expect(collectData(load, () => {})).rejects.toThrow("offline");
});

it("makes no file out of two accounts", async () => {
    const load = vi.fn().mockResolvedValueOnce({ owner: "a", data: {}, next: "rooms:0" }).mockResolvedValueOnce({ owner: "b", data: {}, next: null });
    await expect(collectData(load, () => {})).rejects.toThrow("switched to another account");
});

it("waits when the server says it was too much, and goes on from there", async () => {
    vi.useFakeTimers();
    const load = vi.fn()
        .mockResolvedValueOnce({ owner: "a", data: {}, next: "rooms:0" })
        .mockRejectedValueOnce(new InterviewApiError(429, "Too many attempts"))
        .mockResolvedValueOnce({ owner: "a", data: {}, next: null });
    const file = collectData(load, () => {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await file).size).toBeGreaterThan(0);
    expect(load.mock.calls.map(([from]) => from)).toEqual([undefined, "rooms:0", "rooms:0"]);
});

it("clears what this person left in the browser, and nothing of another account", () => {
    const gone = ["quickdraw:ai:user_1", "qd-notes:user_1:4", "qd-scorecard:user_1:4", "quickdraw:unsent-code:4", "quickdraw:unsent-code:user_1:4", "practice-timer", "qd-call-devices"];
    const stays = ["quickdraw:ai:other", "qd-notes:other:4", "quickdraw:unsent-code:other:4", "theme", "__clerk_environment"];
    for (const key of [...gone, ...stays]) localStorage.setItem(key, "x");
    sessionStorage.setItem("qd-invite-token", "x");
    clearBrowser("user_1");
    expect(Object.keys(localStorage).sort()).toEqual(stays.sort());
    expect(sessionStorage).toHaveLength(0);
});

it("does not wait forever for the drawing server, and does not need it", async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const made: { url: string; onerror?: () => void }[] = [];
    vi.stubGlobal("WebSocket", class { onerror?: () => void; close = close; constructor(public url: string) { made.push(this); } });
    await tellDrawingServer(null);
    expect(made).toHaveLength(0);

    const refused = tellDrawingServer("t");
    expect(made[0]!.url).toMatch(/\?token=t$/);
    made[0]!.onerror!();
    await refused;

    const silent = tellDrawingServer("t");
    await vi.advanceTimersByTimeAsync(4_000);
    await silent;
    expect(close).toHaveBeenCalledTimes(2);
});
