/** Icons on the board, such as a server or a logo. The shape carries its own drawing, so every board can show it. */
import type { Box, Point, Shape } from "./shapes";
import type { SlideElement } from "./uml-slides";

export type IconShape = {
    type: "icon";
    /** SVG path data on a grid of 24 by 24. */
    path: string;
    /** Drawn with a pen. Otherwise the path is filled. */
    line?: boolean;
    label: string;
    x: number;
    y: number;
    /** Icons are always square. The label is below and does not count. */
    size: number;
};

const GRID = 24;
export const ICON_SIZE = 64;
export const MIN_ICON_SIZE = 16;
export const MAX_ICON_SIZE = 2000;
/** Longer than the longest in config/board-icons.json. */
export const MAX_ICON_PATH = 16_000;
export const MAX_ICON_LABEL = 60;
/** Only what path data is made of. */
export const ICON_PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]+$/;

export const iconFontSize = (size: number) => Math.max(10, size / 4);

/** Where the label goes. The width is a guess, because this has to work without a canvas. */
export function iconLabelBox({ x, y, size, label }: IconShape): Box {
    const font = iconFontSize(size), width = label.length * font * 0.56;
    return { x: x + (size - width) / 2, y: y + size + font * 0.3, width, height: font * 1.2 };
}

/** The icon together with its label. */
export function iconArea(icon: IconShape): Box {
    if (!icon.label) return { x: icon.x, y: icon.y, width: icon.size, height: icon.size };
    const label = iconLabelBox(icon), x = Math.min(icon.x, label.x);
    return { x, y: icon.y, width: Math.max(icon.size, label.width), height: label.y + label.height - icon.y };
}

export type Corner = "nw" | "ne" | "sw" | "se";

/** Follows the pointer with one corner, while the opposite one stays where it is. */
export function resizeIcon(start: IconShape, corner: Corner, to: Point): Pick<IconShape, "x" | "y" | "size"> {
    const right = start.x + start.size, bottom = start.y + start.size;
    const west = corner.endsWith("w"), north = corner.startsWith("n");
    const size = Math.min(MAX_ICON_SIZE, Math.max(MIN_ICON_SIZE, west ? right - to.x : to.x - start.x, north ? bottom - to.y : to.y - start.y));
    return { size, x: west ? right - size : start.x, y: north ? bottom - size : start.y };
}

const GAP = 48;
const COLUMNS = [0, 1, -1, 2, -2];

/** The free place nearest to `middle`, so that icons added one after the other do not cover each other. */
export function freePlace(shapes: Shape[], middle: Point): Point {
    const step = ICON_SIZE + GAP;
    const start = { x: middle.x - ICON_SIZE / 2, y: middle.y - ICON_SIZE / 2 };
    const taken = (at: Point) => shapes.some((s) =>
        s.type === "icon" && at.x < s.x + s.size && at.x + ICON_SIZE > s.x && at.y < s.y + s.size && at.y + ICON_SIZE > s.y);
    for (const row of [0, 1, -1, 2, -2]) {
        for (const column of COLUMNS) {
            const at = { x: start.x + column * step, y: start.y + row * step };
            if (!taken(at)) return at;
        }
    }
    return start;
}

// Reading path data is slow, and the board is drawn many times a second
const drawings = new Map<string, Path2D>();
/** More than there are icons to choose from. Only odd paths from someone else get past it. */
const MAX_DRAWINGS = 1000;

export function drawIcon(ctx: CanvasRenderingContext2D, icon: IconShape, color: string): void {
    let drawing = drawings.get(icon.path);
    if (!drawing) {
        if (drawings.size >= MAX_DRAWINGS) drawings.clear();
        drawings.set(icon.path, drawing = new Path2D(icon.path));
    }
    // Nothing set here may stay, because text is measured with the font that was used last
    ctx.save();
    ctx.translate(icon.x, icon.y);
    ctx.scale(icon.size / GRID, icon.size / GRID);
    if (icon.line) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.stroke(drawing);
    } else {
        ctx.fillStyle = color;
        ctx.fill(drawing);
    }
    ctx.restore();

    if (!icon.label) return;
    const box = iconLabelBox(icon);
    ctx.save();
    ctx.font = `${iconFontSize(icon.size)}px Arial`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(icon.label, icon.x + icon.size / 2, box.y);
    ctx.restore();
}

/** For PowerPoint: the drawing as a picture, and the label as text that can be edited there. */
export function iconSlideElements(icon: IconShape, color: string, origin: Point): (SlideElement | { type: "image"; data: string; x: number; y: number; width: number; height: number })[] {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    drawIcon(ctx, { ...icon, x: 0, y: 0, size: 256, label: "" }, color);
    const label = iconLabelBox(icon);
    return [
        { type: "image", data: canvas.toDataURL("image/png"), x: icon.x - origin.x, y: icon.y - origin.y, width: icon.size, height: icon.size },
        ...(icon.label ? [{
            type: "label" as const, text: icon.label, ...label, x: label.x - origin.x, y: label.y - origin.y,
            fontSize: iconFontSize(icon.size), bold: false, italic: false, align: "center" as const, color,
        }] : []),
    ];
}
