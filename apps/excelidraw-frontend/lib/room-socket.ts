/** Kept while offline and sent after reconnecting. Cursors, the laser and who is in the call would be out of date by then. */
const KEEP = new Set(["chat", "update_shape", "delete_shape", "group_message", "sharing_changed"]);
const MAX_KEPT = 2000;
const MAX_DELAY_MS = 15000;
/** When a server stops, everyone on it loses the connection. They must not all come back in the same moment. */
const SPREAD_MS = 1000;
/** A connection must last this long before the next retry starts from a short delay again. */
const STABLE_MS = 5000;

export type RoomSocketStatus = "connecting" | "live" | "reconnecting" | "closed";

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
    private kept: string[] = [];
    private keptShapes = new Set<string>();
    private attempts = 0;
    private everOpen = false;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private stableTimer?: ReturnType<typeof setTimeout>;

    /** `getUrl` runs before every attempt because login tokens expire within a minute. */
    constructor(private readonly roomId: string, private readonly getUrl: () => Promise<string>) {
        super();
        window.addEventListener("online", this.retryNow);
        window.addEventListener("offline", this.drop);
        void this.connect();
    }

    get readyState(): number {
        if (this.status === "closed") return WebSocket.CLOSED;
        return this.status === "live" ? WebSocket.OPEN : WebSocket.CONNECTING;
    }

    send(data: string) {
        if (this.status === "live" && this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(data);
            return;
        }
        if (this.status === "closed") return;
        const message = JSON.parse(data);
        if (!KEEP.has(message.type)) return;
        if (this.kept.length >= MAX_KEPT) return;
        this.kept.push(data);
        const id = message.shapeId ?? message.shape?.id ?? shapeIdOf(message.message);
        if (id) this.keptShapes.add(id);
    }

    close() {
        if (this.status === "closed") return;
        this.setStatus("closed");
        clearTimeout(this.retryTimer);
        clearTimeout(this.stableTimer);
        window.removeEventListener("online", this.retryNow);
        window.removeEventListener("offline", this.drop);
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
            const shapeIds = this.keptShapes;
            for (const data of this.kept) ws.send(data);
            this.kept = [];
            this.keptShapes = new Set();
            this.stableTimer = setTimeout(() => { this.attempts = 0; }, STABLE_MS);

            const again = this.everOpen;
            this.everOpen = true;
            this.setStatus("live");
            this.dispatchEvent(new Event("open"));
            if (again) this.dispatchEvent(new CustomEvent<ReconnectedDetail>("reconnected", { detail: { shapeIds } }));
        };
        ws.onmessage = (event) => {
            if (this.ws !== ws) return;
            const copy = new MessageEvent("message", { data: event.data });
            this.onmessage?.(copy);
            this.dispatchEvent(copy);
        };
        ws.onclose = () => {
            if (this.ws === ws) this.lost();
        };
    };

    private lost() {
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
    private drop = () => {
        const ws = this.ws;
        if (!ws) return;
        this.lost();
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
