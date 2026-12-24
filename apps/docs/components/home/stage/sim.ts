// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
/**
 * QuickDraw as a small model: two browsers, the WebSocket server, the HTTP server, the database
 * and the services outside. The parcels take the same way as in the real code. Nothing in `step` allocates.
 */
export type V3 = readonly [number, number, number];

export const TRAYS = 4;
export const POOL = 140;

export const BROWSERS_AT: readonly V3[] = [[-6.8, 0, -2.6], [-6.8, 0, 2.6]];
export const SOCKET_AT: V3 = [-2.2, 0, 0];
export const HTTP_AT: V3 = [1.9, 0, 3];
export const DATA_AT: V3 = [6.4, 0, 0];
export const VIDEO_AT: V3 = [12.4, 0, -3.4];
export const RUNNER_AT: V3 = [12.4, 0, 0];
export const AI_AT: V3 = [12.4, 0, 3];
const Y = 0.22;

/** How far from the middle of each part a parcel goes in or comes out. */
const enum Edge { Browser = 1.2, Socket = 1.25, Http = 1.2, Data = 1.55, Outside = 1.2 }

export class Path {
    readonly lengths: number[];
    /** Where on the way a parcel appears, and where it is gone. */
    readonly first: number;
    readonly last: number;
    constructor(readonly points: V3[], start: number, end: number) {
        this.lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[2] - points[i]![2]));
        this.first = start;
        this.last = this.lengths.reduce((a, b) => a + b, 0) - end;
    }
    /** Writes the point `distance` along the path into `out` at `o`. */
    at(distance: number, out: Float32Array, o: number) {
        let d = distance;
        for (let i = 0; i < this.lengths.length; i++) {
            const length = this.lengths[i]!;
            if (d <= length || i === this.lengths.length - 1) {
                const k = Math.min(1, Math.max(0, d / length));
                const a = this.points[i]!, b = this.points[i + 1]!;
                out[o] = a[0] + (b[0] - a[0]) * k;
                out[o + 1] = Y;
                out[o + 2] = a[2] + (b[2] - a[2]) * k;
                return;
            }
            d -= length;
        }
    }
}

/** Both browsers keep one line to the WebSocket server, and ask the HTTP server over another one. */
const TO_SOCKET = BROWSERS_AT.map((at) => new Path([at, [SOCKET_AT[0], 0, at[2]], SOCKET_AT], Edge.Browser, Edge.Socket));
const TO_HTTP = BROWSERS_AT.map((at) => new Path([at, [-4.5, 0, at[2]], [-4.5, 0, 5.3], [HTTP_AT[0], 0, 5.3], HTTP_AT], Edge.Browser, Edge.Http));
/** Video goes past the servers. */
const TO_VIDEO = [
    new Path([BROWSERS_AT[0]!, [BROWSERS_AT[0]![0], 0, -5], [VIDEO_AT[0], 0, -5], VIDEO_AT], 0.6, Edge.Outside),
    new Path([BROWSERS_AT[1]!, [-9.2, 0, 2.6], [-9.2, 0, -5], [VIDEO_AT[0], 0, -5], VIDEO_AT], Edge.Browser, Edge.Outside),
];
const SOCKET_DATA = new Path([SOCKET_AT, DATA_AT], Edge.Socket, Edge.Data);
const HTTP_DATA = new Path([HTTP_AT, [DATA_AT[0], 0, HTTP_AT[2]], DATA_AT], Edge.Http, Edge.Data);
const HTTP_RUNNER = new Path([HTTP_AT, [8.6, 0, HTTP_AT[2]], [8.6, 0, 0], RUNNER_AT], Edge.Http, Edge.Outside);
const HTTP_AI = new Path([HTTP_AT, AI_AT], Edge.Http, Edge.Outside);
export const PATHS = [...TO_SOCKET, ...TO_HTTP, ...TO_VIDEO, SOCKET_DATA, HTTP_DATA, HTTP_RUNNER, HTTP_AI];

/** 0 is sent by a browser, 1 is an answer, 2 is video and sound. */
type Tint = 0 | 1 | 2;
interface Hop {
    path: Path;
    /** From the end of the path to its start. */
    back: boolean;
    tint: Tint;
    /** Seconds before it leaves. */
    delay: number;
    /** What leaves when this one has arrived. */
    then: Hop[];
    /** The browser that shows a new shape when it arrives. */
    shows: number;
}
const hop = (path: Path, back: boolean, tint: Tint, then: Hop[] = [], delay = 0, shows = -1): Hop => ({ path, back, tint, delay, then, shows });

const BOTH = [0, 1] as const;
/** Saved first, and then sent to everyone in the room, also back to the sender. */
const DRAW = BOTH.map((from) => hop(TO_SOCKET[from]!, false, 0, [
    hop(SOCKET_DATA, false, 0, [hop(TO_SOCKET[from]!, true, 1), hop(TO_SOCKET[1 - from]!, true, 1, [], 0.35, 1 - from)]),
]));
/** The notes are saved, and the other browser asks for them. */
const NOTES = BOTH.map((from) => [
    hop(TO_HTTP[from]!, false, 0, [hop(HTTP_DATA, false, 0)]),
    hop(TO_HTTP[1 - from]!, false, 0, [hop(TO_HTTP[1 - from]!, true, 1)], 1.6),
]);
const asks = (outside: Path) => BOTH.map((from) => hop(TO_HTTP[from]!, false, 0, [
    hop(outside, false, 0, [hop(outside, true, 1, [hop(TO_HTTP[from]!, true, 1)], 0.6)]),
]));
const RUN = asks(HTTP_RUNNER);
const ASK = asks(HTTP_AI);
/** The HTTP server answers with a token. Then the browsers and the video service talk to each other. */
const CALL = BOTH.flatMap((from) => [
    hop(TO_HTTP[from]!, false, 0, [hop(TO_HTTP[from]!, true, 1)], from * 0.3),
    ...Array.from({ length: 7 }, (_, i) => hop(TO_VIDEO[from]!, i % 2 === 1, 2, [], 3.4 + i * 0.35 + from * 0.15)),
]);

export const ACTIONS = ["draw", "notes", "run", "call", "ask"] as const;
export type Action = (typeof ACTIONS)[number];

const SPEED = 4.6;
const WORK = 0.7;
/** The way the head of the WebSocket server looks: to the first browser, to the second, to the database. */
const LOOKS = [2.63, 3.66, 0];

export class Sim {
    readonly position = new Float32Array(POOL * 3);
    readonly scale = new Float32Array(POOL);
    readonly tint = new Uint8Array(POOL);
    private hops: (Hop | null)[] = Array(POOL).fill(null);
    private wait = new Float32Array(POOL);
    private travelled = new Float32Array(POOL);

    /** Seconds of work left in each tray of the HTTP server, and what leaves after it. */
    readonly trays = new Float32Array(TRAYS);
    private after: (Hop[] | null)[] = Array(TRAYS).fill(null);

    /** Shapes on the board of each browser. */
    readonly shapes = [2, 2];
    /** These count up, so the scene can react to a change. */
    readonly sent = [0, 0];
    written = 0;
    looks = LOOKS[2]!;

    private untilNext = 0.2;
    private turn = 0;

    private start(next: Hop, delay = 0) {
        for (let p = 0; p < POOL; p++) {
            if (this.hops[p]) continue;
            this.hops[p] = next;
            this.wait[p] = next.delay + delay;
            this.travelled[p] = 0;
            this.scale[p] = 0;
            this.tint[p] = next.tint;
            return;
        }
    }

    private startAll(next: Hop[], delay = 0) {
        for (const each of next) this.start(each, delay);
    }

    private draw(from: number, delay = 0) {
        this.start(DRAW[from]!, delay);
        // Your own page does not wait for the server
        this.shapes[from]!++;
    }

    /** What a person does in the first browser. */
    act(action: Action) {
        // Without other traffic, so the way is easy to follow
        this.untilNext = action === "call" ? 9 : 6;
        if (action === "draw") for (let i = 0; i < 3; i++) this.draw(0, i * 0.4);
        else if (action === "notes") this.startAll(NOTES[0]!);
        else if (action === "run") this.start(RUN[0]!);
        else if (action === "ask") this.start(ASK[0]!);
        else this.startAll(CALL);
    }

    private arrive(done: Hop) {
        const { path, back, then, shows } = done;
        const goesTo = back ? path.points[0] : path.points.at(-1);
        if (goesTo === DATA_AT) this.written++;
        if (shows >= 0) this.shapes[shows]!++;
        if (goesTo === HTTP_AT) {
            // From the top, where it can be seen
            for (let t = TRAYS - 1; t >= 0; t--) {
                if (this.trays[t]! > 0) continue;
                this.trays[t] = WORK;
                this.after[t] = then;
                return;
            }
        }
        this.startAll(then);
    }

    step(dt: number) {
        this.untilNext -= dt;
        if (this.untilNext <= 0) {
            this.untilNext = 0.55 + Math.random() * 0.8;
            this.turn++;
            const from = Math.random() < 0.6 ? this.turn % 2 : 1 - (this.turn % 2);
            if (this.turn % 5 === 0) this.startAll(NOTES[from]!);
            else this.draw(from);
        }

        for (let t = 0; t < TRAYS; t++) {
            if (this.trays[t]! <= 0) continue;
            this.trays[t]! -= dt;
            if (this.trays[t]! > 0) continue;
            this.trays[t] = 0;
            const next = this.after[t]!;
            this.after[t] = null;
            this.startAll(next);
        }

        for (let p = 0; p < POOL; p++) {
            const now = this.hops[p];
            if (!now) {
                this.scale[p] = 0;
                continue;
            }
            const { path, back } = now;
            if (this.wait[p]! > 0) {
                this.wait[p]! -= dt;
                if (this.wait[p]! > 0) continue;
                const from = TO_SOCKET.indexOf(path);
                if (from >= 0 && back) this.looks = LOOKS[from]!;
                else if (path === SOCKET_DATA) this.looks = LOOKS[2]!;
                if (!back && BROWSERS_AT.includes(path.points[0]!)) this.sent[BROWSERS_AT.indexOf(path.points[0]!)]!++;
            }
            this.travelled[p]! += dt * SPEED * (now.tint === 2 ? 2.6 : 1);
            const total = path.last - path.first;
            const gone = Math.min(total, this.travelled[p]!);
            path.at(back ? path.last - gone : path.first + gone, this.position, p * 3);
            this.scale[p] = Math.min(1, this.scale[p]! + dt * 6);
            if (gone >= total) {
                this.hops[p] = null;
                this.scale[p] = 0;
                this.arrive(now);
            }
        }
    }
}
