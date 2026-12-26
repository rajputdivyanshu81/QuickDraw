// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POINTER_REST_MS, POINTER_SEND_MS, PointerLayer, pointerColor } from "./pointers";

class FakeSocket extends EventTarget {
    readyState = 1;
    sent: { type: string; x?: number; y?: number }[] = [];
    send(data: string) { this.sent.push(JSON.parse(data)); }
    receive(message: object) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) })); }
    get pointers() { return this.sent.filter((m) => m.type === "pointer"); }
}

let socket: FakeSocket, layer: HTMLElement, camera: { x: number; y: number; scale: number }, pointers: PointerLayer;
const onOthers = vi.fn();
const from = (userId: string, x = 10, y = 20, name = userId) => socket.receive({ type: "pointer", userId, name, x, y });
const shown = () => [...layer.children].map((e) => e.textContent);

beforeEach(() => {
    vi.useFakeTimers();
    onOthers.mockClear();
    socket = new FakeSocket();
    layer = document.createElement("div");
    camera = { x: 0, y: 0, scale: 1 };
    pointers = new PointerLayer(layer, "1", socket as unknown as WebSocket, camera, onOthers);
});
afterEach(() => { pointers.stop(); vi.useRealTimers(); });

it("asks who is here, and sends nothing while alone", () => {
    expect(socket.sent).toEqual([{ type: "room_people", roomId: "1" }]);
    pointers.move(5, 5);
    socket.receive({ type: "room_people", others: 0 });
    pointers.move(6, 6);
    vi.advanceTimersByTime(1000);
    expect(socket.pointers).toEqual([]);
});

it("sends at most 20 times a second, and always the last place", () => {
    socket.receive({ type: "room_people", others: 1 });
    expect(onOthers).toHaveBeenLastCalledWith(1);
    for (let i = 1; i <= 1000; i++) { pointers.move(i, 0); vi.advanceTimersByTime(1); }
    vi.advanceTimersByTime(POINTER_SEND_MS);
    expect(socket.pointers.length).toBeGreaterThan(15);
    expect(socket.pointers.length).toBeLessThanOrEqual(21);
    expect(socket.pointers.at(-1)!.x).toBe(1000);
});

it("sends the laser as rarely, in place of the pointer", () => {
    socket.receive({ type: "room_people", others: 1 });
    for (let i = 1; i <= 100; i++) { pointers.move(i, 0, "laser_pointer"); vi.advanceTimersByTime(5); }
    vi.advanceTimersByTime(POINTER_SEND_MS);
    const lasers = socket.sent.filter(m => m.type === "laser_pointer");
    expect(lasers.length).toBeGreaterThan(5);
    expect(lasers.length).toBeLessThanOrEqual(11);
    expect(lasers.at(-1)!.x).toBe(100);
    expect(socket.pointers).toEqual([]);
});

it("alone in the room, the laser still goes to my other windows, but only over an open connection", () => {
    const lasers = () => socket.sent.filter(m => m.type === "laser_pointer").length;
    pointers.move(5, 5, "laser_pointer");
    vi.advanceTimersByTime(POINTER_SEND_MS);
    expect(lasers()).toBe(1);
    socket.readyState = 3;
    pointers.move(6, 6, "laser_pointer");
    vi.advanceTimersByTime(POINTER_SEND_MS);
    expect(lasers()).toBe(1);
});

it("sends the place on the board, not on the screen", () => {
    socket.receive({ type: "room_people", others: 1 });
    Object.assign(camera, { x: 100, y: 50, scale: 2 });
    pointers.move(300, 250);
    vi.advanceTimersByTime(POINTER_SEND_MS);
    expect(socket.pointers).toEqual([{ type: "pointer", roomId: "1", x: 100, y: 100 }]);
});

it("shows a name at the right place, also after the view moves", () => {
    from("ann", 10, 20, "<b>Ann</b>");
    vi.advanceTimersByTime(50);
    expect(shown()).toEqual(["<b>Ann</b>"]);
    Object.assign(camera, { x: 5, y: 5, scale: 2 });
    pointers.place();
    expect((layer.firstElementChild as HTMLElement).style.transform).toBe("translate(25px, 45px)");
    from("ann", 200, 20);
    vi.advanceTimersByTime(1000);
    expect((layer.firstElementChild as HTMLElement).style.transform).toBe("translate(405px, 45px)");
});

it("fades after a rest, and stays while it moves", () => {
    from("ann"); from("bob");
    vi.advanceTimersByTime(POINTER_REST_MS - 100);
    from("bob", 11);
    vi.advanceTimersByTime(1000);
    expect(shown()).toEqual(["bob"]);
    vi.advanceTimersByTime(POINTER_REST_MS);
    expect(shown()).toEqual([]);
});

it("can be hidden and shown again", () => {
    from("ann");
    pointers.setHidden(true);
    from("ann");
    expect(shown()).toEqual([]);
    pointers.setHidden(false);
    from("ann");
    expect(shown()).toEqual(["ann"]);
});

it("the laser takes the place of the pointer", () => {
    from("ann"); from("bob");
    socket.receive({ type: "laser_pointer", userId: "ann", x: 1, y: 1 });
    expect(shown()).toEqual(["bob"]);
});

it("after a lost connection it starts again by asking", () => {
    socket.receive({ type: "room_people", others: 2 });
    from("ann");
    socket.dispatchEvent(new Event("close"));
    expect(shown()).toEqual([]);
    expect(onOthers).toHaveBeenLastCalledWith(0);
    pointers.move(1, 1);
    vi.advanceTimersByTime(1000);
    expect(socket.pointers).toEqual([]);
    socket.dispatchEvent(new Event("open"));
    expect(socket.sent.filter((m) => m.type === "room_people")).toHaveLength(2);
});

it("leaves nothing behind when the board closes", () => {
    socket.receive({ type: "room_people", others: 1 });
    from("ann");
    pointers.move(1, 1);
    pointers.stop();
    from("bob");
    vi.advanceTimersByTime(1000);
    expect(shown()).toEqual([]);
    expect(socket.pointers).toEqual([]);
});

it("gives a person the same color each time", () => {
    expect(pointerColor("user_1")).toBe(pointerColor("user_1"));
    expect(new Set(["a", "b", "c", "d", "e", "f"].map(pointerColor)).size).toBeGreaterThan(3);
});
