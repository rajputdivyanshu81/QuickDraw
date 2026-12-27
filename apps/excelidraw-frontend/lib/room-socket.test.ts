// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomSocket } from "./room-socket";

class FakeWs {
    static CONNECTING = 0; static OPEN = 1; static CLOSED = 3;
    static all: FakeWs[] = [];
    readyState = 0;
    sent: { type: string }[] = [];
    onopen?: () => void; onclose?: (e?: { code: number }) => void; onmessage?: (e: { data: string }) => void;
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

const change = (x: number) => JSON.stringify({ type: "update_shape", roomId: "1", shape: { id: "a", x } });
const erase = JSON.stringify({ type: "delete_shape", roomId: "1", shapeId: "a" });
const say = (message: object) => latest().onmessage!({ data: JSON.stringify(message) });
const saved = (n: number) => say({ type: "saved", n });
const failed = (n: number, again = true) => say({ type: "save_failed", n, again });
/** Opens the connection to a server that answers, or to an older one. */
const enter = (answers = true) => { latest().open(); say({ type: "room_access", roomId: "1", id: 1, role: "OWNER", canEdit: true, ...(answers && { answers }) }); };
const sent = () => latest().sent as unknown as { type: string; n?: number; again?: number; message?: string; shape?: { x: number } }[];
const shapeIn = (message?: string) => JSON.parse(message!).shape;

it("sends a change again that the server could not save, tells the person, and stops when it is saved", async () => {
    const told: (string | null)[] = [], heard = vi.fn();
    room.addEventListener("saving", () => told.push(room.trouble));
    room.addEventListener("message", heard);
    enter();
    heard.mockClear();
    room.send(shape("a"));
    expect(sent().at(-1)).toMatchObject({ type: "chat", n: 1 });
    failed(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sent().at(-1)).toMatchObject({ type: "chat", n: 2, again: 5_000 });
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(told).toEqual(["late"]);
    expect(room.hasUnsaved).toBe(true);
    saved(2);
    expect(told).toEqual(["late", null]);
    expect(room.hasUnsaved).toBe(false);
    expect(heard).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent()).toHaveLength(3); // join, and twice the drawing
});

it("tells the person too when the server does not answer at all", async () => {
    enter();
    room.send(shape("a"));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(room.trouble).toBe(null);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(room.trouble).toBe("late");
});

it("a new shape that was changed before it is saved goes as one, as it is now", async () => {
    enter();
    room.send(shape("a"));
    room.send(change(1));
    expect(sent().slice(1).map(m => m.type)).toEqual(["chat", "update_shape"]);
    failed(1);
    room.send(change(2)); // waits, because the server does not know the shape
    saved(2); // "nothing to change" is no reason to forget it
    expect(sent()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sent()).toHaveLength(4);
    expect(sent()[3]).toMatchObject({ type: "chat", n: 4 });
    expect(shapeIn(sent()[3]!.message)).toEqual({ id: "a", x: 2 });
    failed(4);
    room.send(erase);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sent().at(-1)!.type).toBe("delete_shape");
    saved(5);
    expect(room.hasUnsaved).toBe(false);
});

it("brings what was not answered to the next server, once that says that it answers", async () => {
    const reconnected = vi.fn();
    room.addEventListener("reconnected", e => reconnected([...(e as CustomEvent).detail.shapeIds]));
    enter();
    room.send(shape("a")); room.send(shape("b")); saved(2);
    latest().close();
    room.send(shape("c"));
    expect(room.hasUnsaved).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    latest().open();
    expect(sent().slice(1).map(m => shapeIn(m.message).id)).toEqual(["c"]); // never sent before, so it cannot be there already
    expect(reconnected).toHaveBeenCalledExactlyOnceWith(["a", "c"]);
    say({ type: "room_access", roomId: "1", answers: true });
    expect(sent()).toHaveLength(3);
    expect(shapeIn(sent()[2]!.message).id).toBe("a");
    expect(sent()[2]!.again).toBeGreaterThan(0);
});

it("a shape that was erased and brought back while offline is changed and not made a second time", async () => {
    enter();
    latest().close();
    room.send(erase);
    room.send(JSON.stringify({ type: "chat", roomId: "1", message: JSON.stringify({ shape: { id: "a", x: 4 } }) }));
    room.send(shape("brief")); room.send(JSON.stringify({ type: "delete_shape", roomId: "1", shapeId: "brief" }));
    await vi.advanceTimersByTimeAsync(1_000);
    enter();
    expect(sent().slice(1)).toEqual([{ type: "update_shape", roomId: "1", shape: { id: "a", x: 4 }, n: expect.any(Number) }]);
});

it("says so when there is more than it can keep", async () => {
    enter();
    for (let i = 0; i < 2000; i++) room.send(shape(`s${i}`));
    expect(room.trouble).toBe(null);
    room.send(shape("one more"));
    expect(room.trouble).toBe("lost");
});

it("an older server never answers: nothing is sent twice, and nobody is told that something is wrong", async () => {
    enter(false);
    room.send(shape("a")); room.send(change(1));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(room.trouble).toBe(null);
    latest().close();
    await vi.advanceTimersByTimeAsync(2_000);
    enter(false);
    expect(types(latest())).toEqual(["join_room"]);
});

it("does not send again what the server refuses, and says so for a while", async () => {
    enter();
    room.send(shape("a"));
    failed(1, false);
    expect(room.trouble).toBe("lost");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(room.trouble).toBe(null);
    expect(sent()).toHaveLength(2);
});

it("a message that is too large for the server does not end every new connection", async () => {
    enter();
    room.send(shape("a".repeat(500))); room.send(shape("b"));
    latest().readyState = 3; latest().onclose!({ code: 1009 });
    await vi.advanceTimersByTimeAsync(1_000);
    enter();
    expect(sent().slice(1).map(m => shapeIn(m.message).id)).toEqual(["b"]);
});

it("someone who goes on writing in one shape is not told that it is late", async () => {
    enter();
    for (let n = 1; n < 40; n++) {
        room.send(change(n));
        await vi.advanceTimersByTimeAsync(500);
        if (n > 1) saved(n - 1);
        expect(room.trouble).toBe(null);
    }
});
