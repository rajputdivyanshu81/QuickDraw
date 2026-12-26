/** The pictures of one board, loaded once each. */
import type { Point, Shape } from "./shapes";
import type { SlideElement } from "./uml-slides";
import { inkOn } from "./ink";

export type ImageShape = Extract<Shape, { type: "image" }>;
type Picture = { state: "loading" | "failed" | "ready"; done: Promise<void>; image?: HTMLImageElement; blob?: Blob };

/** Each can have 24 MB, and the address for one is only good for a short time. */
const AT_ONCE = 6;

const isImage = (shape: Shape): shape is ImageShape => shape.type === "image";
/** An older shape holds the picture itself. */
const keyOf = (shape: ImageShape) => shape.data ?? shape.picture ?? "";

const dataUrlOf = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});

export class Pictures {
    private readonly known = new Map<string, Picture>();
    private readonly urls: string[] = [];
    private readonly waiting: (() => void)[] = [];
    private free = AT_ONCE;
    private stopped = false;

    /** `load` gets the bytes of a stored picture. `onChange` is called when one can be drawn, or could not be loaded. */
    constructor(private readonly load: (picture: string) => Promise<Blob>, private readonly onChange: () => void = () => { }) { }

    /** What is known now. Starts to load the picture the first time. */
    of(shape: ImageShape): Picture {
        const key = keyOf(shape);
        return this.known.get(key) ?? this.start(key, async () => shape.data ?? this.turn(() => this.load(shape.picture ?? "")));
    }

    /** A picture that was just added from this computer, so that it is not loaded again. */
    add(picture: string, file: Blob) {
        this.start(picture, async () => file);
    }

    /** Waits until each picture is there or has failed. Never throws. */
    async ready(shapes: Shape[]): Promise<void> {
        await Promise.all(shapes.filter(isImage).map((shape) => this.of(shape).done));
    }

    /** How many different pictures could not be loaded. */
    missing(shapes: Shape[]): number {
        return new Set(shapes.filter(isImage).filter((shape) => this.of(shape).state !== "ready").map(keyOf)).size;
    }

    /** The picture itself as text, for a slide. null when it could not be loaded. */
    async dataUrl(shape: ImageShape): Promise<string | null> {
        if (shape.data !== undefined) return shape.data;
        const picture = this.of(shape);
        await picture.done;
        return picture.state === "ready" && picture.blob ? dataUrlOf(picture.blob).catch(() => null) : null;
    }

    /** Lets those that failed be tried again when they are drawn next. */
    retry() {
        for (const [key, { state }] of this.known) if (state === "failed") this.known.delete(key);
    }

    /** Gives the memory back. */
    stop() {
        this.stopped = true;
        this.urls.forEach((url) => URL.revokeObjectURL(url));
    }

    private start(key: string, load: () => Promise<string | Blob>): Picture {
        const picture: Picture = { state: "loading", done: Promise.resolve() };
        this.known.set(key, picture);
        picture.done = (async () => {
            try {
                const source = await load();
                if (this.stopped) return;
                let url = source as string;
                if (typeof source !== "string") {
                    picture.blob = source;
                    this.urls.push(url = URL.createObjectURL(source));
                }
                const image = new Image();
                await new Promise((resolve, reject) => {
                    image.onload = resolve;
                    image.onerror = reject;
                    image.src = url;
                });
                picture.image = image;
                picture.state = "ready";
            } catch (e) {
                picture.state = "failed";
                if (!key.startsWith("data:")) console.warn("A picture could not be loaded", e);
            }
            if (!this.stopped) this.onChange();
        })();
        return picture;
    }

    private async turn<T>(work: () => Promise<T>): Promise<T> {
        if (this.free > 0) this.free--;
        else await new Promise<void>((resolve) => this.waiting.push(resolve));
        try {
            return await work();
        } finally {
            const next = this.waiting.shift();
            if (next) next();
            else this.free++;
        }
    }
}

const NO_PICTURE = "This picture could not be loaded";

/** Draws a picture, or a frame with words in its place, so that nobody takes it for lost. */
export function drawImageShape(ctx: CanvasRenderingContext2D, shape: ImageShape, pictures: Pictures, background: string) {
    const { state, image } = pictures.of(shape);
    if (image) return ctx.drawImage(image, shape.x, shape.y, shape.width, shape.height);
    // A picture inside the drawing is there at once
    if (shape.data !== undefined) return;
    // Dragging a corner past another one makes a size negative
    const x = Math.min(shape.x, shape.x + shape.width), y = Math.min(shape.y, shape.y + shape.height);
    const width = Math.abs(shape.width), height = Math.abs(shape.height);
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = inkOn(background);
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(x, y, width, height);
    ctx.font = `${Math.min(16, width / 16)}px Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state === "loading" ? "Loading the picture…" : NO_PICTURE, x + width / 2, y + height / 2, width);
    ctx.restore();
}

/** For PowerPoint: the picture itself, or a frame that says that it is missing. */
export async function imageSlideElements(shape: ImageShape, pictures: Pictures, color: string, origin: Point): Promise<(SlideElement | { type: "image"; data: string; x: number; y: number; width: number; height: number })[]> {
    const place = { x: shape.x - origin.x, y: shape.y - origin.y, width: shape.width, height: shape.height };
    const data = await pictures.dataUrl(shape);
    if (data !== null) return [{ type: "image", data, ...place }];
    return [
        { type: "rect", ...place, color },
        { type: "label", text: NO_PICTURE, ...place, fontSize: Math.min(16, Math.abs(shape.width) / 16), bold: false, italic: false, align: "center", color, font: "Arial" },
    ];
}
