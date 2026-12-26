/** At most 20 positions a second. */
export const POINTER_SEND_MS = 50;
/** A pointer that rests this long fades. */
export const POINTER_REST_MS = 5000;
const FADE_MS = 400;
/** Dark enough for the white name. */
const COLORS = ["#c2410c", "#0f766e", "#7c3aed", "#be185d", "#1d4ed8", "#4d7c0f"];

/** The same person has the same color for everyone. */
export function pointerColor(userId: string): string {
    let sum = 0;
    for (const char of userId) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
    return COLORS[sum % COLORS.length]!;
}

interface Person {
    element: HTMLElement;
    /** Where it is drawn, on its way to the last position that arrived. */
    x: number;
    y: number;
    toX: number;
    toY: number;
    timer?: ReturnType<typeof setTimeout>;
}

/**
 * The pointers of the other people, in a layer above the board, so the board is not drawn
 * again each time one moves. Nothing here is saved.
 */
export class PointerLayer {
    private people = new Map<string, Person>();
    /** Other people in the room, or 0 when there is no connection. */
    private others = 0;
    private hidden = false;
    private mine: { x: number; y: number; type: "pointer" | "laser_pointer" } | null = null;
    private lastSent = 0;
    private sendTimer?: ReturnType<typeof setTimeout>;
    private frame = 0;

    constructor(
        private readonly layer: HTMLElement,
        private readonly roomId: string,
        private readonly socket: WebSocket,
        private readonly camera: { x: number; y: number; scale: number },
        private readonly onOthers: (count: number) => void = () => {}
    ) {
        // Not onmessage: the board owns that
        socket.addEventListener("message", this.receive);
        socket.addEventListener("open", this.ask);
        socket.addEventListener("close", this.lost);
        if (socket.readyState === WebSocket.OPEN) this.ask();
    }

    /** My pointer or my laser moved, in pixels from the corner of the board. */
    move(x: number, y: number, type: "pointer" | "laser_pointer" = "pointer") {
        if (!this.isSeen(type)) return;
        this.mine = { x, y, type };
        // The last position is sent too, so others see where I stopped
        this.sendTimer ??= setTimeout(this.sendMine, Math.max(0, this.lastSent + POINTER_SEND_MS - Date.now()));
    }

    /** Alone in the room, the laser still goes to my other windows: one may be on the screen that everyone looks at. */
    private isSeen(type: "pointer" | "laser_pointer") {
        return this.others > 0 || (type === "laser_pointer" && this.socket.readyState === WebSocket.OPEN);
    }

    /** Takes one away at once, for example because that person now uses the laser. */
    remove(userId: string) {
        const person = this.people.get(userId);
        if (!person) return;
        clearTimeout(person.timer);
        person.element.remove();
        this.people.delete(userId);
    }

    setHidden(hidden: boolean) {
        this.hidden = hidden;
        if (hidden) this.clear();
    }

    /** Call after the view moved or zoomed. */
    place() {
        const { x, y, scale } = this.camera;
        for (const person of this.people.values()) {
            person.element.style.transform = `translate(${person.x * scale + x}px, ${person.y * scale + y}px)`;
        }
    }

    stop() {
        this.socket.removeEventListener("message", this.receive);
        this.socket.removeEventListener("open", this.ask);
        this.socket.removeEventListener("close", this.lost);
        clearTimeout(this.sendTimer);
        cancelAnimationFrame(this.frame);
        this.clear();
    }

    private send(message: Record<string, unknown>) {
        this.socket.send(JSON.stringify({ ...message, roomId: this.roomId }));
    }

    private ask = () => this.send({ type: "room_people" });

    private lost = () => {
        this.setOthers(0);
        this.clear();
    };

    private setOthers(count: number) {
        if (count === this.others) return;
        this.others = count;
        this.onOthers(count);
    }

    private sendMine = () => {
        this.sendTimer = undefined;
        if (!this.mine || !this.isSeen(this.mine.type)) return;
        this.lastSent = Date.now();
        const { x, y, scale } = this.camera;
        this.send({ type: this.mine.type, x: (this.mine.x - x) / scale, y: (this.mine.y - y) / scale });
    };

    private receive = (event: MessageEvent) => {
        const message = JSON.parse(event.data);
        if (message.type === "room_people") this.setOthers(message.others);
        else if (message.type === "laser_pointer") this.remove(message.userId);
        else if (message.type === "pointer" && !this.hidden) this.show(message);
    };

    private show({ userId, name, x, y }: { userId: string; name: string; x: number; y: number }) {
        let person = this.people.get(userId);
        if (!person) {
            person = { element: this.draw(userId), x, y, toX: x, toY: y };
            this.people.set(userId, person);
            this.layer.append(person.element);
        }
        person.element.lastElementChild!.textContent = name;
        person.element.style.opacity = "1";
        person.toX = x;
        person.toY = y;
        clearTimeout(person.timer);
        person.timer = setTimeout(() => this.fade(userId), POINTER_REST_MS);
        this.frame ||= requestAnimationFrame(this.glide);
    }

    private fade(userId: string) {
        const person = this.people.get(userId);
        if (!person) return;
        person.element.style.opacity = "0";
        person.timer = setTimeout(() => this.remove(userId), FADE_MS);
    }

    /** Moves smoothly between the positions that arrive. */
    private glide = () => {
        this.frame = 0;
        const step = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 1 : 0.4;
        let moving = false;
        for (const person of this.people.values()) {
            const dx = person.toX - person.x, dy = person.toY - person.y;
            const near = Math.hypot(dx, dy) * this.camera.scale < 0.5;
            person.x = near ? person.toX : person.x + dx * step;
            person.y = near ? person.toY : person.y + dy * step;
            moving ||= !near;
        }
        this.place();
        if (moving) this.frame = requestAnimationFrame(this.glide);
    };

    private draw(userId: string): HTMLElement {
        const element = document.createElement("div");
        element.style.cssText = `position:absolute;left:0;top:0;opacity:0;transition:opacity ${FADE_MS}ms;color:${pointerColor(userId)}`;
        element.innerHTML = '<svg width="18" height="20" viewBox="0 0 18 20" style="display:block"><path d="M1 1l5.2 16 3-6.4 6.8-2.2z" fill="currentColor" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
        const label = document.createElement("span");
        label.style.cssText = "position:absolute;left:14px;top:16px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 6px;font-size:12px;line-height:18px;color:#fff;background:" + pointerColor(userId);
        element.append(label);
        return element;
    }

    private clear() {
        for (const userId of [...this.people.keys()]) this.remove(userId);
    }
}
