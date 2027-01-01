// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(async () => ({ data: { messages: board.map((shape, id) => ({ id, message: JSON.stringify({ shape }) })) } })) } }));
const { boardPicture, drawPicture, initDraw } = await import("./index");
const { Pictures, imageSlideElements } = await import("./pictures");
const { parseShape } = await import("./shapes");

const PICTURE = "1b4e28ba-2fa1-41d2-883f-0016d3cca427", OTHER = "2b4e28ba-2fa1-41d2-883f-0016d3cca427";
const place = { x: 0, y: 0, width: 40, height: 30 };
const stored = (id: string, picture = PICTURE, more = {}) => ({ id, type: "image" as const, picture, ...place, ...more });
const inline = (id: string, data = "data:image/png;base64,eA==") => ({ id, type: "image" as const, data, ...place });

let board: object[], drawn: string[];
/** The canvas writes down what is drawn on it, and gives that back as its picture. */
beforeEach(() => {
    board = [];
    drawn = [];
    const seen = new WeakMap<HTMLCanvasElement, string[]>();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
        const own = seen.get(this) ?? seen.set(this, []).get(this)!;
        return new Proxy({}, {
            get: (_, key) => key === "drawImage" ? (image: { src: string }) => { own.push(image.src); drawn.push(image.src); }
                : key === "fillText" ? (text: string) => { own.push(text); drawn.push(text); }
                    : key === "clearRect" ? () => { own.length = 0; }
                        : key === "measureText" ? () => ({ width: 10 }) : () => { },
            set: () => true,
        }) as never;
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) { return `drawn:${(seen.get(this) ?? []).join("|")}`; });
    vi.stubGlobal("Image", class {
        onload?: () => void; onerror?: () => void; address = "";
        get src() { return this.address; }
        set src(address: string) { this.address = address; queueMicrotask(() => address.includes("broken") ? this.onerror?.() : this.onload?.()); }
    });
    let made = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn((blob: Blob) => `blob:${blob.type || ++made}`), revokeObjectURL: vi.fn() }));
    vi.spyOn(console, "warn").mockImplementation(() => { });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const blob = (name: string) => new Blob(["x"], { type: name });
/** Our server gives an address for each picture, and the store has those in `has`. */
function server(has: string[]) {
    const fake = vi.fn(async (url: string) => {
        const name = /[0-9a-f-]{36}/.exec(url)![0];
        if (!url.startsWith("https://store")) return has.includes(name) ? new Response(JSON.stringify({ url: `https://store.test/${name}` })) : new Response("{}", { status: 404 });
        return { ok: true, blob: async () => blob(name) };
    });
    vi.stubGlobal("fetch", fake);
    return fake;
}
const socket = () => Object.assign(new EventTarget(), { send: vi.fn(), onmessage: null as ((e: MessageEvent) => void) | null });
async function open(shapes: object[], onCapture?: (slide: any) => void) {
    board = shapes;
    const canvas = document.body.appendChild(document.createElement("canvas"));
    canvas.width = canvas.height = 200;
    const ws = socket();
    const drawer = (await initDraw(canvas, "1", ws as never, "select", "t", undefined, "#ffffff", onCapture))!;
    await vi.waitFor(() => expect(drawer.shapes()).toHaveLength(shapes.length));
    return { drawer, ws, canvas };
}

it("keeps a picture in the drawing as it was, and takes only a real name for a stored one", () => {
    const old = inline("a");
    expect(parseShape(old)).toEqual(old);
    expect(parseShape(stored("a"))).toEqual(stored("a"));
    expect(parseShape({ ...old, picture: PICTURE })).toEqual(old);
    for (const picture of ["../2/x", `${PICTURE}/x`, "", 5, undefined]) expect(parseShape({ ...stored("a"), picture })).toBeNull();
});

it("shows that a picture is loading, then the picture, and loads it once for all its copies", async () => {
    const fake = server([PICTURE]);
    const { drawer } = await open([stored("a"), stored("b")]);
    expect(drawn).toContain("Loading the picture…");
    await vi.waitFor(() => expect(drawn).toContain(`blob:${PICTURE}`));
    expect(fake).toHaveBeenCalledTimes(2); // the address and the bytes
    drawer.cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(`blob:${PICTURE}`);
});

it("says in its place that a picture could not be loaded, and tries again after a reconnect", async () => {
    const has: string[] = [];
    // The same answer as for a picture that belongs to another room
    const fake = server(has);
    const { drawer, ws } = await open([stored("a")]);
    await vi.waitFor(() => expect(drawn).toContain("This picture could not be loaded"));
    drawer.redraw();
    drawer.redraw();
    expect(fake).toHaveBeenCalledTimes(1);
    expect(await drawer.picture()).toEqual({ address: "drawn:This picture could not be loaded", missing: 1 });
    has.push(PICTURE);
    ws.dispatchEvent(new CustomEvent("reconnected", { detail: { shapeIds: [] } }));
    await vi.waitFor(() => expect(drawn).toContain(`blob:${PICTURE}`));
    drawer.cleanup();
});

it("an exported board waits for its pictures", async () => {
    server([PICTURE]);
    const { drawer } = await open([stored("a"), inline("b")]);
    expect(await drawer.picture()).toEqual({ address: `drawn:blob:${PICTURE}|data:image/png;base64,eA==`, missing: 0 });
    drawer.cleanup();
});

describe("the small picture for the AI", () => {
    let saved: { drawn: string; width: number; height: number; type?: string; quality?: number }[], sizes: number[];
    beforeEach(() => {
        saved = [];
        sizes = [5];
        vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done, type, quality) {
            saved.push({ drawn: this.toDataURL(), width: this.width, height: this.height, type, quality });
            done(new Blob([new Uint8Array(sizes.shift()!)], { type }));
        });
    });

    it("waits for pictures, leaves out what would break it, and changes nothing on the board", async () => {
        server([PICTURE]);
        const far = { ...inline("e", "https://elsewhere.test/x.png"), x: 3000 };
        const arrow = { id: "z", type: "arrow", fromId: "a", toId: "e", startX: 0, startY: 0, endX: 9, endY: 9 };
        const { drawer } = await open([stored("a"), inline("b", "data:image/png,broken"), { ...inline("c"), x: 1000 }, far, arrow]);
        const before = structuredClone(drawer.shapes());
        const picture = await drawer.smallPicture();
        expect([picture!.type, picture!.size]).toEqual(["image/jpeg", 5]);
        expect(saved).toMatchObject([{ drawn: `drawn:blob:${PICTURE}|data:image/png;base64,eA==`, type: "image/jpeg", quality: 0.9 }]);
        expect(drawer.shapes()).toEqual(before);
        drawer.cleanup();
    });

    it("is at most 1200 pixels wide and high", async () => {
        const { drawer } = await open([inline("a"), { ...inline("b"), x: 5000, y: 2000 }]);
        await drawer.smallPicture();
        expect(saved[0]!.width).toBe(1200);
        expect(saved[0]!.height).toBeLessThan(600);
        drawer.cleanup();
    });

    it("is never larger than the AI takes, and there is none of an empty board", async () => {
        const { drawer } = await open([inline("a")]);
        sizes = [1_000_001, 1_000_000];
        expect((await drawer.smallPicture())!.size).toBe(1_000_000);
        expect(saved.map((s) => s.quality)).toEqual([0.9, 0.5]);
        sizes = [1_000_001, 1_000_001];
        expect(await drawer.smallPicture()).toBeNull();
        drawer.cleanup();
        saved = [];
        const { drawer: empty } = await open([]);
        expect([await empty.smallPicture(), saved]).toEqual([null, []]);
        empty.cleanup();
    });
});

it("a new picture and its copy hold only the name, and are not loaded from the store", async () => {
    const fake = server([]);
    const { drawer, ws, canvas } = await open([]);
    expect(drawer.insertImage({ stored: PICTURE, file: blob("mine") }, 0, 0, 40, 30)).toBe(true);
    canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: 10, clientY: 10 }));
    canvas.dispatchEvent(new MouseEvent("mouseup", { clientX: 10, clientY: 10 }));
    for (const key of ["c", "v"]) window.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true }));
    const sent = ws.send.mock.calls.map(([text]) => JSON.parse(JSON.parse(text).message).shape);
    expect(sent.map((s) => [s.type, s.picture, s.data])).toEqual([["image", PICTURE, undefined], ["image", PICTURE, undefined]]);
    expect(sent[0].id).not.toBe(sent[1].id);
    expect((await drawer.picture()).address).toBe("drawn:blob:mine|blob:mine");
    expect(fake).not.toHaveBeenCalled();
    drawer.setReadOnly(true);
    expect(drawer.insertImage({ data: "data:," }, 0, 0, 1, 1)).toBe(false);
    drawer.cleanup();
});

it("a slide gets the picture itself, or a frame that says that it is missing", async () => {
    server([PICTURE]);
    const slides: any[] = [];
    const { drawer, canvas } = await open([stored("a"), inline("b"), stored("c", OTHER)], (slide) => slides.push(slide));
    drawer.updateTool("ppt-capture");
    canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: 1, clientY: 1 }));
    canvas.dispatchEvent(new MouseEvent("mouseup", { clientX: 100, clientY: 100 }));
    await vi.waitFor(() => expect(slides).toHaveLength(1));
    expect(slides[0].elements.map((e: any) => e.data ?? e.text ?? e.type)).toEqual(["data:application/octet-stream;base64,eA==", "data:image/png;base64,eA==", "rect", "This picture could not be loaded"]);
    drawer.cleanup();
});

it("the report draws again when a picture arrives", async () => {
    let arrive = (_: Blob) => { };
    const canvas = document.createElement("canvas"), shapes = [stored("a")];
    const pictures = new Pictures(() => new Promise((resolve) => { arrive = resolve; }), () => drawPicture(canvas, shapes, pictures));
    expect(drawPicture(canvas, shapes, pictures)).toBe(true);
    expect(canvas.toDataURL()).toBe("drawn:Loading the picture…");
    arrive(blob("late"));
    await vi.waitFor(() => expect(canvas.toDataURL()).toBe("drawn:blob:late"));
});

it("the copy of someone's data holds the pictures, and counts those it does not have", async () => {
    const fake = server([PICTURE]);
    const shapes = [stored("a", PICTURE, { pictureUrl: `https://store.test/${PICTURE}` }), inline("b"), inline("c", "data:image/png,broken"), stored("d", OTHER), inline("e", "https://elsewhere.test/x.png")];
    expect(await boardPicture(shapes)).toEqual({ picture: `drawn:blob:${PICTURE}|data:image/png;base64,eA==`, missing: 2 });
    // Straight from the store: the person may not be able to open that board any more
    expect(fake.mock.calls).toEqual([[`https://store.test/${PICTURE}`, expect.anything()]]);
});

it("loads a few at a time", async () => {
    let now = 0, most = 0;
    const pictures = new Pictures(async () => {
        most = Math.max(most, ++now);
        await new Promise((resolve) => setTimeout(resolve, 1));
        now--;
        return blob("x");
    });
    const many = Array.from({ length: 20 }, (_, i) => stored(`s${i}`, `${String(i).padStart(8, "0")}-2fa1-41d2-883f-0016d3cca427`));
    await pictures.ready(many);
    expect([most, pictures.missing(many)]).toEqual([6, 0]);
    expect(await imageSlideElements(many[0]!, pictures, "black", { x: 5, y: 5 })).toMatchObject([{ type: "image", x: -5, y: -5 }]);
});
