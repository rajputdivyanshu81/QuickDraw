/** How shapes look besides their colour, and the words inside them. */
import type { Box, Point, Shape } from "./shapes";
import type { SlideElement } from "./uml-slides";
import { textWidth, wrapText } from "./text";

/** A field that is missing means the usual look, so boards from before this look the same. */
export type Style = {
    /** Filled with a light tint of its own colour. */
    fill?: true;
    stroke?: "thin" | "thick";
    dash?: true;
    textSize?: "small" | "large";
};

/** What can be chosen for each kind of shape. */
const STYLES: Partial<Record<Shape["type"], readonly (keyof Style)[]>> = {
    rect: ["fill", "stroke", "dash", "textSize"],
    circle: ["fill", "stroke", "dash", "textSize"],
    line: ["stroke", "dash"],
    arrow: ["stroke", "dash"],
    pencil: ["stroke"],
    text: ["textSize"],
};
const VALUES: Record<keyof Style, readonly unknown[]> = { fill: [true], dash: [true], stroke: ["thin", "thick"], textSize: ["small", "large"] };

export const STYLE_KEYS = Object.keys(VALUES) as (keyof Style)[];

export const stylesOf = (type: string): readonly (keyof Style)[] => Object.hasOwn(STYLES, type) ? STYLES[type as Shape["type"]]! : [];

/** Only the parts of a style that this kind of shape has. */
export function styleFor(type: string, style: Style): Style {
    return Object.fromEntries(stylesOf(type).filter((key) => VALUES[key].includes(style[key])).map((key) => [key, style[key]]));
}

/** The shape with another look. `undefined` brings the usual one back. */
export function restyled<T extends Shape>(shape: T, change: Style): T {
    const after = { ...shape };
    for (const key of stylesOf(shape.type)) {
        if (!(key in change)) continue;
        delete after[key];
        Object.assign(after, styleFor(shape.type, { [key]: change[key] }));
    }
    return after;
}

export const lineWidthOf = ({ stroke }: Style) => stroke === "thin" ? 1 : stroke === "thick" ? 4 : 2;
export const textSizeOf = ({ textSize }: Style) => textSize === "small" ? 14 : textSize === "large" ? 28 : 20;

/** Sets the pen for a shape. The caller puts it back. */
export function pen(ctx: CanvasRenderingContext2D, style: Style, color: string): void {
    const width = lineWidthOf(style);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    if (style.dash) ctx.setLineDash([4 + 2 * width, 3 + 1.5 * width]);
}

/** How strong the tint is, from 0 to 1. The server knows it too, for PowerPoint. */
const TINT = 0.16;
export const MAX_SHAPE_LABEL = 200;
const PADDING = 8;
const LINE_HEIGHT = 1.25;

export type PlainShape = Extract<Shape, { type: "rect" | "circle" | "line" | "pencil" }>;
type LabelledShape = Extract<Shape, { type: "rect" | "circle" }>;

/** Everything that is only lines, with the words inside it. */
export function drawPlainShape(ctx: CanvasRenderingContext2D, shape: PlainShape, color: string): void {
    ctx.save();
    pen(ctx, shape, color);
    ctx.beginPath();
    if (shape.type === "rect") ctx.rect(shape.x, shape.y, shape.width, shape.height);
    else if (shape.type === "circle") ctx.arc(shape.centerX, shape.centerY, shape.radius, 0, 2 * Math.PI);
    else {
        const points = shape.type === "pencil" ? shape.points : [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }];
        if (points.length > 1) points.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        // The corners of a thick pencil line would stick out
        if (shape.type === "pencil" && shape.stroke === "thick") ctx.lineJoin = ctx.lineCap = "round";
    }
    if (shape.fill) {
        ctx.globalAlpha = TINT;
        ctx.fill();
        ctx.globalAlpha = 1;
    }
    ctx.stroke();
    if ((shape.type === "rect" || shape.type === "circle") && shape.label) {
        const { lines, size, x, y, width, height } = labelLayout(shape);
        ctx.font = `${size}px Arial`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        lines.forEach((line, i) => ctx.fillText(line, x + width / 2, y + (height / lines.length) * (i + 0.5)));
    }
    ctx.restore();
}

/** The room for words: inside the border, and in a circle the largest square. */
export function labelRoom(shape: LabelledShape): Box {
    if (shape.type === "circle") {
        const half = shape.radius * Math.SQRT1_2;
        return { x: shape.centerX - half, y: shape.centerY - half, width: half * 2, height: half * 2 };
    }
    const width = Math.abs(shape.width), height = Math.abs(shape.height), pad = Math.min(PADDING, width / 4);
    return { x: Math.min(shape.x, shape.x + shape.width) + pad, y: Math.min(shape.y, shape.y + shape.height), width: width - 2 * pad, height };
}

/** The words in lines, in the middle of the shape. When there are too many, they stick out above and below. */
export function labelLayout(shape: LabelledShape): Box & { lines: string[]; size: number } {
    const room = labelRoom(shape), size = textSizeOf(shape);
    const lines = wrapText(shape.label ?? "", size, room.width);
    const width = Math.max(...lines.map((line) => textWidth(line, size))), height = lines.length * size * LINE_HEIGHT;
    return { lines, size, width, height, x: room.x + (room.width - width) / 2, y: room.y + (room.height - height) / 2 };
}

/** For PowerPoint: each line as text that can be edited there. The server draws the shape. */
export function labelElements(shape: LabelledShape, color: string, origin: Point): SlideElement[] {
    if (!shape.label) return [];
    const { lines, size, x, y, width, height } = labelLayout(shape), each = height / lines.length;
    return lines.map((text, i) => (
        { type: "label", text, x: x - origin.x, y: y - origin.y + i * each, width, height: each, fontSize: size, bold: false, italic: false, align: "center", color, font: "Arial" }));
}
