import type { RoomAccessMessage, SaveAnswer } from "@repo/common/share";

/** What gets saved. Kept here until the server says that it is, also while offline. */
const SAVED = new Set(["chat", "update_shape", "delete_shape", "group_message"]);
const MAX_KEPT = 2000;
/** Most answers come within a tenth of a second. After this, the person is told. */
const LATE_MS = 10_000;
/** The database was away for longer than the server waits, so there is no hurry. */
const AGAIN_MS = 5_000;
/** How long someone is told that a change was refused. */
const LOST_MS = 20_000;
const MAX_DELAY_MS = 15000;
/** When a server stops, everyone on it loses the connection. They must not all come back in the same moment. */
const SPREAD_MS = 1000;
/** A connection must last this long before the next retry starts from a short delay again. */
const STABLE_MS = 5000;

export type RoomSocketStatus = "connecting" | "live" | "reconnecting" | "closed";

/** `late`: changes are not saved yet, and are sent again. `lost`: one was refused, or there were too many. */
export type SaveTrouble = "late" | "lost";

/** All unsaved changes of one shape in one message, or one line of the chat. */
interface Unsaved {
    message: { type: string; message?: string; shape?: { id: string }; shapeId?: string };
    shapeId?: string;
    /** The numbers under which parts of it were sent. The server answers with these. */
    sentAs: number[];
    since: number;
    /** Has to be sent, because it never was or because it did not work. */
    waiting: boolean;
}

/** `reconnected` event detail: shapes changed here while offline, which the server's copy may not have yet. */
export interface ReconnectedDetail {
    shapeIds: Set<string>;
}

/**
 * The room's WebSocket, which reconnects by itself. It stays the same object, so the
 * canvas, chat and code editor can use it like a normal WebSocket.
 */
export class RoomSocket extends EventTarget {
    status: RoomSocketStatus = "connecting";
    onmessage: ((event: MessageEvent) => void) | null = null;

    private ws: WebSocket | null = null;
    /** Told to the server after reconnecting: that the sharing changed. */
    private kept: string[] = [];
    private unsaved = new Map<string, Unsaved>();
    private lost = false;
    private lastNumber = 0;
    /** What the server of this connection said. An older one never answers, so then nothing can be known. */
    private answers: boolean | null = null;
    private watching?: ReturnType<typeof setInterval>;
    private lostTimer?: ReturnType<typeof setTimeout>;
    private againTimer?: ReturnType<typeof setTimeout>;
    private attempts = 0;
    private everOpen = false;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private stableTimer?: ReturnType<typeof setTimeout>;

    /** `getUrl` runs before every attempt because login tokens expire within a minute. */
    constructor(private readonly roomId: string, private readonly getUrl: () => Promise<string>) {
        super();
        window.addEventListener("online", this.retryNow);
        window.addEventListener("offline", this.reconnect);
        void this.connect();
    }

    get readyState(): number {
        if (this.status === "closed") return WebSocket.CLOSED;
        return this.status === "live" ? WebSocket.OPEN : WebSocket.CONNECTING;
    }

    /** What the person has to know about their last changes. */
    get trouble(): SaveTrouble | null {
        if (this.lost) return "lost";
        return this.answers && [...this.unsaved.values()].some((u) => Date.now() - u.since > LATE_MS) ? "late" : null;
    }

    /** Closing the page now would lose something. */
    get hasUnsaved(): boolean {
        return this.trouble === "late" || (this.status === "reconnecting" && this.unsaved.size > 0);
    }

    private get live() { return this.status === "live" && this.ws?.readyState === WebSocket.OPEN; }

    send(data: string) {
        if (this.status === "closed") return;
        const message = JSON.parse(data);
        if (SAVED.has(message.type)) this.save(message);
        else if (this.live) this.ws!.send(data);
        // Cursors, the laser and who is in the call would be out of date by then
        else if (message.type === "sharing_changed" && this.kept.length < MAX_KEPT) this.kept.push(data);
    }

    private save(message: Unsaved["message"]) {
        const shapeId = message.shapeId ?? message.shape?.id ?? shapeIdOf(message.message);
        const n = ++this.lastNumber;
        const key = shapeId ?? `said-${n}`;
        const before = this.unsaved.get(key);
        // What is not saved yet goes first, and then this is a part of it
        const waiting = !this.live || !!before?.waiting;
        if (!waiting) this.ws!.send(JSON.stringify({ ...message, n }));
        if (this.live && this.answers === false) return;
        if (!before && this.unsaved.size >= MAX_KEPT) return this.setLost();
        this.unsaved.delete(key); // so that it becomes the last one
        if (before && !before.sentAs.length) {
            // The server never heard of the one before. A new shape that is erased again is nothing at all,
            // and one that was erased and is back is still there.
            if (message.type === "delete_shape" && before.message.type === "chat") return;
            if (message.type === "chat" && before.message.type === "delete_shape") {
                message = { ...before.message, type: "update_shape", shapeId: undefined, shape: JSON.parse(message.message!).shape };
            }
        }
        this.unsaved.set(key, {
            // The server knows nothing of a shape that was never saved, so it needs all of it and not a change
            message: message.type === "update_shape" && before?.message.type === "chat"
                ? { ...before.message, message: JSON.stringify({ shape: message.shape }) }
                : message,
            shapeId,
            sentAs: [...before?.sentAs ?? [], ...(waiting ? [] : [n])],
            since: before?.since ?? Date.now(),
            waiting
        });
        this.watching ??= setInterval(this.look, 1000);
    }

    /** Sends what is waiting. `again` tells the server that it may have it already. */
    private sendWaiting(which: (u: Unsaved) => boolean = () => true) {
        for (const u of this.unsaved.values()) {
            if (!u.waiting || !which(u)) continue;
            const again = u.sentAs.length ? Math.max(0, Date.now() - u.since) : undefined;
            u.sentAs = [++this.lastNumber];
            u.waiting = false;
            this.ws!.send(JSON.stringify({ ...u.message, n: this.lastNumber, again }));
        }
    }

    /** True for messages that are only for this class. */
    private takeIn(data: string): boolean {
        if (!/^\{"type":"(saved|save_failed|room_access)"/.test(data)) return false;
        const message = JSON.parse(data) as SaveAnswer | (RoomAccessMessage & { type: "room_access" });
        if (message.type === "room_access") {
            if (this.answers !== null) return false; // only their rights changed
            this.answers = !!message.answers;
            this.sendWaiting();
            if (!this.answers) this.unsaved.clear();
            this.look();
            return false;
        }
        const [key, unsaved] = [...this.unsaved].find(([, u]) => u.sentAs.includes(message.n)) ?? [];
        if (!key || !unsaved) return true;
        if (message.type === "save_failed" && message.again) {
            unsaved.waiting = true;
            this.againTimer ??= setTimeout(() => {
                this.againTimer = undefined;
                if (this.live && this.answers) this.sendWaiting();
            }, AGAIN_MS + Math.random() * SPREAD_MS);
        } else if (message.type === "save_failed") {
            this.unsaved.delete(key);
            this.setLost();
        } else if (!unsaved.waiting) {
            unsaved.sentAs = unsaved.sentAs.filter((n) => n > message.n);
            unsaved.since = Date.now(); // someone who goes on writing in one shape always has something on the way
            if (!unsaved.sentAs.length) this.unsaved.delete(key);
        }
        this.look();
        return true;
    }

    private setLost() {
        this.lost = true;
        clearTimeout(this.lostTimer);
        this.lostTimer = setTimeout(() => { this.lost = false; this.look(); }, LOST_MS);
        this.look();
    }

    private told: SaveTrouble | null = null;
    private look = () => {
        if (!this.unsaved.size) {
            clearInterval(this.watching);
            this.watching = undefined;
        }
        if (this.trouble === this.told) return;
        this.told = this.trouble;
        this.dispatchEvent(new Event("saving"));
    };

    close() {
        if (this.status === "closed") return;
        this.setStatus("closed");
        clearTimeout(this.retryTimer);
        clearTimeout(this.stableTimer);
        clearTimeout(this.againTimer);
        clearTimeout(this.lostTimer);
        clearInterval(this.watching);
        window.removeEventListener("online", this.retryNow);
        window.removeEventListener("offline", this.reconnect);
        const ws = this.ws;
        this.ws = null;
        ws?.close();
        this.dispatchEvent(new Event("close"));
    }

    private setStatus(status: RoomSocketStatus) {
        this.status = status;
        this.dispatchEvent(new Event("status"));
    }

    private connect = async () => {
        let url: string;
        try {
            url = await this.getUrl();
        } catch {
            this.retryLater();
            return;
        }
        if (this.status === "closed" || this.ws) return;

        const ws = new WebSocket(url);
        this.ws = ws;
        ws.onopen = () => {
            if (this.ws !== ws) return;
            ws.send(JSON.stringify({ type: "join_room", roomId: this.roomId }));
            for (const data of this.kept) ws.send(data);
            this.kept = [];
            this.answers = null;
            const all = [...this.unsaved.values()];
            const shapeIds = new Set(all.flatMap((u) => u.shapeId ?? []));
            // Nobody answers any more what was sent before. It goes when this server says that it answers,
            // because then it also looks if it has it already.
            for (const u of all) u.waiting = true;
            this.sendWaiting((u) => !u.sentAs.length);
            this.stableTimer = setTimeout(() => { this.attempts = 0; }, STABLE_MS);

            const again = this.everOpen;
            this.everOpen = true;
            this.setStatus("live");
            this.dispatchEvent(new Event("open"));
            if (again) this.dispatchEvent(new CustomEvent<ReconnectedDetail>("reconnected", { detail: { shapeIds } }));
        };
        ws.onmessage = (event) => {
            if (this.ws !== ws || this.takeIn(event.data)) return;
            const copy = new MessageEvent("message", { data: event.data });
            this.onmessage?.(copy);
            this.dispatchEvent(copy);
        };
        ws.onclose = (event) => {
            if (this.ws !== ws) return;
            // A message was too large. Sent again, it would end every connection.
            if (event?.code === 1009) {
                const size = ([, u]: [string, Unsaved]) => JSON.stringify(u.message).length;
                const largest = [...this.unsaved].sort((a, b) => size(b) - size(a))[0];
                if (largest) this.unsaved.delete(largest[0]);
                this.setLost();
            }
            this.disconnected();
        };
    };

    private disconnected() {
        this.ws = null;
        clearTimeout(this.stableTimer);
        this.retryLater();
        this.dispatchEvent(new Event("close"));
    }

    private retryLater() {
        if (this.status === "closed") return;
        if (this.status !== "reconnecting") this.setStatus("reconnecting");
        clearTimeout(this.retryTimer);
        const delay = Math.min(1000 * 2 ** this.attempts++, MAX_DELAY_MS) + Math.random() * SPREAD_MS;
        this.retryTimer = setTimeout(this.connect, delay);
    }

    /** Skips the wait before the next attempt. Does nothing while connected or connecting. */
    retryNow = () => {
        if (this.status !== "reconnecting" || this.ws) return;
        clearTimeout(this.retryTimer);
        void this.connect();
    };

    /** Browsers can take minutes to notice a dead connection, and would lose edits sent meanwhile. */
    reconnect = () => {
        const ws = this.ws;
        if (!ws) return;
        this.disconnected();
        ws.close();
    };
}

function shapeIdOf(message: unknown): string | undefined {
    try {
        return JSON.parse(String(message)).shape?.id;
    } catch {
        return undefined;
    }
}
