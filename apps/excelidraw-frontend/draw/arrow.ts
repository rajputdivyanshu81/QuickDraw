/** Arrows, and the shapes their ends are joined to. Only the drawing needs a canvas. */
import type { Box, Point, Shape } from "./shapes";
import { iconLabelBox } from "./icon";
import { pen, textSizeOf, type Style } from "./style";
import { textWidth } from "./text";
import { classBox, edgeToEdge, sideBySide, type Outline } from "./uml";
import type { SlideElement } from "./uml-slides";

export type ArrowShape = {
    type: "arrow";
    /** For an end that is joined to a shape, this is only where it was last. `aimArrows` works it out again. */
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    /** The shapes that the start and the end are joined to. */
    fromId?: string;
    toId?: string;
    label?: string;
};
export type ArrowEnd = "start" | "end";

export const MAX_ARROW_LABEL = 60;
export const ARROW_LABEL_SIZE = 15;
const HEAD_LENGTH = 15;
/** Between an arrow and something without a border of its own. */
const GAP = 6;

const around = (box: Box, gap: number): Box => ({ x: box.x - gap, y: box.y - gap, width: box.width + 2 * gap, height: box.height + 2 * gap });
const middleOf = (box: Box): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** Where arrows to a shape stop. Null when arrows cannot be joined to it. */
export function outlineOf(shape: Shape): Outline | null {
    switch (shape.type) {
        case "rect":
        case "image": {
            const box = {
                x: Math.min(shape.x, shape.x + shape.width), y: Math.min(shape.y, shape.y + shape.height),
                width: Math.abs(shape.width), height: Math.abs(shape.height)
            };
            // A click without dragging leaves a rectangle that nobody can see
            if (box.width + box.height < 4) return null;
            return shape.type === "image" ? around(box, GAP) : box;
        }
        case "circle":
            if (shape.radius < 2) return null;
            return { x: shape.centerX - shape.radius, y: shape.centerY - shape.radius, width: shape.radius * 2, height: shape.radius * 2, round: true };
        case "class":
            return classBox(shape);
        case "icon":
            return {
                ...around({ x: shape.x, y: shape.y, width: shape.size, height: shape.size }, GAP),
                ...(shape.label && { label: around(iconLabelBox(shape), GAP) })
            };
        case "text": {
            // `y` is the line that the letters stand on
            const size = textSizeOf(shape);
            return around({ x: shape.x, y: shape.y - size * 0.8, width: textWidth(shape.text, size), height: size }, GAP);
        }
        default:
            return null;
    }
}

const nearBox = (box: Box, p: Point, reach: number) =>
    p.x >= box.x - reach && p.x <= box.x + box.width + reach && p.y >= box.y - reach && p.y <= box.y + box.height + reach;
const holds = (outline: Outline, p: Point, reach: number) => outline.round
    ? nearBox(outline, p, reach) && Math.hypot(p.x - middleOf(outline).x, p.y - middleOf(outline).y) <= outline.width / 2 + reach
    : nearBox(outline, p, reach) || (!!outline.label && nearBox(outline.label, p, reach));

/** A shape that arrows can be joined to. */
type Target = { id: string; isText: boolean; outline: Outline; area: number };
const targetsOf = (shapes: Shape[]): Target[] => shapes.flatMap((shape) => {
    const outline = outlineOf(shape);
    return outline ? [{ id: shape.id, isText: shape.type === "text", outline, area: outline.width * outline.height }] : [];
});

function targetAt(targets: Target[], here: Point, other: Point, reach: number): string | undefined {
    let best: Target | undefined;
    for (const target of targets) {
        // Something around both ends is a frame, and the arrow is a drawing inside it
        if (!holds(target.outline, here, reach) || holds(target.outline, other, reach)) continue;
        // Words in a box are its name, so they only count when there is nothing else. Otherwise the smallest one
        // is meant, because it is inside or on top of the others.
        if (!best || (target.isText === best.isText ? target.area <= best.area : best.isText)) best = target;
    }
    return best?.id;
}

/** The shape that an end of the arrow belongs to at the place where it is. `reach` is how far outside still counts. */
export function shapeAtEnd(shapes: Shape[], arrow: ArrowShape, end: ArrowEnd, reach: number): string | undefined {
    const ends = [{ x: arrow.startX, y: arrow.startY }, { x: arrow.endX, y: arrow.endY }] as const;
    const [here, other] = end === "start" ? ends : [ends[1], ends[0]];
    return targetAt(targetsOf(shapes), here, other, reach);
}

const COLUMN = 256, MOST_COLUMNS = 64;

/**
 * Tells which of many boxes are around a point, in their order. A board can have thousands of both, so the boxes are kept
 * by columns of the board, and a point is compared only with those in its own.
 */
export function boxesAround(boxes: Box[]): (p: Point) => number[] {
    const columns = new Map<number, number[]>(), wide: number[] = [];
    boxes.forEach(({ x, width }, i) => {
        const first = Math.floor(x / COLUMN), more = Math.floor((x + width) / COLUMN) - first;
        if (!(more <= MOST_COLUMNS)) return void wide.push(i);
        for (let n = 0; n <= more; n++) {
            const column = columns.get(first + n);
            if (column) column.push(i);
            else columns.set(first + n, [i]);
        }
    });
    return (p) => [...(columns.get(Math.floor(p.x / COLUMN)) ?? []), ...wide].filter((i) => nearBox(boxes[i]!, p, 0)).sort((a, b) => a - b);
}

/**
 * Like shapeAtEnd, for all loose ends of a board: every shape is measured only once. The first of `reaches`, from small to
 * large, that finds a shape counts.
 */
export function shapeFinder(shapes: Shape[], reaches: readonly number[]): (here: Point, other: Point) => string | undefined {
    const targets = targetsOf(shapes), furthest = Math.max(...reaches);
    const near = boxesAround(targets.map(({ outline: { x, y, width, height, label } }) => {
        const left = Math.min(x, label?.x ?? x), right = Math.max(x + width, label ? label.x + label.width : x);
        const bottom = Math.max(y + height, label ? label.y + label.height : y);
        return around({ x: left, y, width: right - left, height: bottom - y }, furthest);
    }));
    return (here, other) => {
        const some = near(here).map((i) => targets[i]!);
        for (const reach of reaches) {
            const id = targetAt(some, here, other, reach);
            if (id !== undefined) return id;
        }
    };
}

/**
 * Moves the joined ends of all arrows to the edge of their shapes. An end whose shape is not on the board stays
 * where it was last. Nothing is sent when a shape moves, because every board works this out for itself.
 */
export function aimArrows(shapes: Shape[]): void {
    const arrows = shapes.filter(s => s.type === "arrow" && (s.fromId || s.toId)) as (ArrowShape & { id: string })[];
    if (arrows.length === 0) return;

    const wanted = new Set(arrows.flatMap(a => [a.fromId, a.toId]));
    const outlines = new Map<string | undefined, Outline>();
    for (const shape of shapes) {
        const outline = wanted.has(shape.id) && outlineOf(shape);
        if (outline) outlines.set(shape.id, outline);
    }

    const both: (ArrowShape & { id: string; fromId: string; toId: string })[] = [];
    for (const arrow of arrows) {
        const from = outlines.get(arrow.fromId), to = outlines.get(arrow.toId);
        if (from && to) {
            if (arrow.fromId !== arrow.toId) both.push(arrow as (typeof both)[number]);
        } else if (from || to) {
            // A loose end is a tiny box around its point
            const [start, end] = between(from ?? around({ x: arrow.startX, y: arrow.startY, width: 0, height: 0 }, 0.5),
                to ?? around({ x: arrow.endX, y: arrow.endY, width: 0, height: 0 }, 0.5));
            if (from) [arrow.startX, arrow.startY] = [start.x, start.y];
            else [arrow.endX, arrow.endY] = [end.x, end.y];
        }
    }
    for (const { link, offset } of sideBySide(both)) {
        const [start, end] = between(outlines.get(link.fromId)!, outlines.get(link.toId)!, offset);
        Object.assign(link, { startX: start.x, startY: start.y, endX: end.x, endY: end.y });
    }
}

/** Shapes that cover each other leave no gap for an arrow. Then it goes between their middles, so that it can still be seen. */
const between = (from: Outline, to: Outline, offset = 0): [Point, Point] => edgeToEdge(from, to, offset) ?? [middleOf(from), middleOf(to)];

/** Beside the middle of the line: above it, or to the right when it goes straight up or down. */
export function arrowLabelBox({ startX, startY, endX, endY, label = "" }: ArrowShape): Box {
    const length = Math.hypot(endX - startX, endY - startY) || 1;
    // Straight away from the line
    let x = (endY - startY) / length, y = (startX - endX) / length;
    if (x < 2 * y) [x, y] = [-x, -y];
    const width = textWidth(label, ARROW_LABEL_SIZE), height = ARROW_LABEL_SIZE * 1.2;
    const away = 4 + (Math.abs(x) * width + Math.abs(y) * height) / 2;
    return { x: (startX + endX) / 2 + x * away - width / 2, y: (startY + endY) / 2 + y * away - height / 2, width, height };
}

export function drawArrow(ctx: CanvasRenderingContext2D, arrow: ArrowShape & Style, color: string): void {
    const { startX, startY, endX, endY, label } = arrow;
    const angle = Math.atan2(endY - startY, endX - startX);
    const thick = arrow.stroke === "thick", head = thick ? HEAD_LENGTH * 1.5 : HEAD_LENGTH;
    // A thick line would be wider than the tip, so it ends inside the head
    const short = thick ? Math.min(head / 2, Math.hypot(endX - startX, endY - startY)) : 0;
    // Nothing set here may stay, because text is measured with the font that was used last
    ctx.save();
    pen(ctx, arrow, color);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX - short * Math.cos(angle), endY - short * Math.sin(angle));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    for (const side of [-Math.PI / 6, Math.PI / 6]) ctx.lineTo(endX - head * Math.cos(angle + side), endY - head * Math.sin(angle + side));
    ctx.closePath();
    ctx.fill();
    if (label) {
        const middle = middleOf(arrowLabelBox(arrow));
        ctx.font = `${ARROW_LABEL_SIZE}px Arial`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, middle.x, middle.y);
    }
    ctx.restore();
}

/** For PowerPoint: the words beside an arrow, as text that can be edited there. The server draws the arrow. */
export function arrowLabelElements(arrow: ArrowShape, color: string, origin: Point): SlideElement[] {
    if (!arrow.label) return [];
    const box = arrowLabelBox(arrow);
    return [{ type: "label", text: arrow.label, ...box, x: box.x - origin.x, y: box.y - origin.y, fontSize: ARROW_LABEL_SIZE, bold: false, italic: false, align: "center", color }];
}
