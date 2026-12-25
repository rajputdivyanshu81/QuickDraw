import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/config", () => ({ HTTP_BACKEND: "https://http.test", WS_URL: "wss://ws.test" }));
const send = vi.fn();
let wakeBackends: typeof import("./wake-backends").wakeBackends;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", send);
    send.mockReset();
    vi.resetModules(); // a new page load
    ({ wakeBackends } = await import("./wake-backends"));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const answers = async () => { const { http, ws } = wakeBackends(); return Promise.all([http, ws]); };

it("asks both servers once, and again only when the answer is old", async () => {
    send.mockResolvedValue({ status: 200 });
    expect(await answers()).toEqual([true, true]);
    expect(await answers()).toEqual([true, true]);
    expect(send.mock.calls.map(([url]) => String(url)).sort()).toEqual(["https://http.test/health", "https://ws.test/health"]);
    vi.advanceTimersByTime(11 * 60_000);
    await answers();
    expect(send).toHaveBeenCalledTimes(4);
});

it("keeps asking a server that is still starting", async () => {
    let asked = 0;
    send.mockImplementation(async (url: URL) => {
        if (url.host === "http.test") return { status: 404 }; // an older version is awake too
        if (++asked === 1) throw new TypeError("Failed to fetch");
        return { status: asked === 2 ? 503 : 200 };
    });
    const both = answers();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await both).toEqual([true, true]);
    expect(asked).toBe(3);
});

it("gives up after 90 seconds without an error, and a later call tries again", async () => {
    send.mockRejectedValue(new TypeError("Failed to fetch"));
    const both = answers();
    await vi.advanceTimersByTimeAsync(93_000);
    expect(await both).toEqual([false, false]);
    const before = send.mock.calls.length;
    send.mockResolvedValue({ status: 200 });
    expect(await answers()).toEqual([true, true]);
    expect(send).toHaveBeenCalledTimes(before + 2);
});
