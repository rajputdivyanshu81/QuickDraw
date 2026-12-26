// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomSocket } from "./room-socket";

class FakeWs {
    static CONNECTING = 0; static OPEN = 1; static CLOSED = 3;
    static all: FakeWs[] = [];
    readyState = 0;
    sent: { type: string }[] = [];
    onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: string }) => void;
    constructor(public url: string) { FakeWs.all.push(this); }
    send(data: string) { this.sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; this.onclose?.(); }
    open() { this.readyState = 1; this.onopen?.(); }
}
const latest = () => FakeWs.all.at(-1)!;
const types = (ws: FakeWs) => ws.sent.map(m => m.type);
const shape = (id: string) => JSON.stringify({ type: "chat", roomId: "1", message: JSON.stringify({ shape: { id } }) });
let n = 0, room: RoomSocket;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeWs);
    vi.spyOn(Math, "random").mockReturnValue(0);
    FakeWs.all = []; n = 0;
    room = new RoomSocket("1", async () => `ws://x?token=${++n}`);
    await vi.advanceTimersByTimeAsync(0);
});
afterEach(() => { room.close(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("joins first and keeps what was drawn before the connection opened", () => {
    room.send(shape("a"));
    latest().open();
    expect(types(latest())).toEqual(["join_room", "chat"]);
    expect(room.readyState).toBe(1);
});

it("reconnects with a new token and sends offline edits once, in order", async () => {
    const reconnected = vi.fn();
    room.addEventListener("reconnected", e => reconnected([...(e as CustomEvent).detail.shapeIds]));
    latest().open();
    expect(reconnected).not.toHaveBeenCalled();
    latest().close();
    expect(room.status).toBe("reconnecting");
    room.send(shape("a"));
    room.send(JSON.stringify({ type: "laser_pointer", x: 1, y: 1 }));
    room.send(JSON.stringify({ type: "delete_shape", shapeId: "b" }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(latest().url).toContain("token=2");
    latest().open();
    expect(types(latest())).toEqual(["join_room", "chat", "delete_shape"]);
    expect(reconnected).toHaveBeenCalledExactlyOnceWith(["a", "b"]);
    latest().close();
    await vi.advanceTimersByTimeAsync(2000);
    latest().open();
    expect(types(latest())).toEqual(["join_room"]);
});

it("retryNow skips the wait, but never makes a second connection", async () => {
    room.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWs.all).toHaveLength(1); // still connecting
    latest().close();
    room.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWs.all).toHaveLength(2);
    latest().open();
    room.retryNow();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(FakeWs.all).toHaveLength(2);
});

it("slows down when the server keeps closing the connection", async () => {
    for (let i = 0; i < 4; i++) { latest().open(); latest().close(); await vi.advanceTimersByTimeAsync(1000 * 2 ** i); }
    expect(FakeWs.all).toHaveLength(5);
    latest().open(); latest().close();
    await vi.advanceTimersByTimeAsync(14000);
    expect(FakeWs.all).toHaveLength(5);
});

it("does not come back in the same moment as everyone else, and never earlier", async () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    latest().open();
    latest().close();
    await vi.advanceTimersByTimeAsync(1499);
    expect(FakeWs.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWs.all).toHaveLength(2);
});

it("keeps trying when a login token cannot be fetched", async () => {
    room.close();
    let fail = true;
    room = new RoomSocket("1", async () => { if (fail) throw new Error(); return "ws://y"; });
    await vi.advanceTimersByTimeAsync(0);
    fail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(latest().url).toBe("ws://y");
});

it("reacts at once when the browser goes offline and online", async () => {
    latest().open();
    window.dispatchEvent(new Event("offline"));
    expect(room.status).toBe("reconnecting");
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWs.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20000);
    expect(FakeWs.all).toHaveLength(2);
});

it("delivers messages to both kinds of listener, and stops after close", async () => {
    const a = vi.fn(), b = vi.fn();
    room.onmessage = a;
    room.addEventListener("message", b);
    latest().open();
    latest().onmessage!({ data: "hi" });
    expect(a.mock.calls[0]![0].data).toBe("hi");
    expect(b).toHaveBeenCalledTimes(1);
    room.close();
    await vi.advanceTimersByTimeAsync(60000);
    expect(FakeWs.all).toHaveLength(1);
});
