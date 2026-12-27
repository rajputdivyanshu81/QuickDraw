import { PICTURE_ID } from "@repo/common/limits";
import type { ClassShape, ConnectorShape } from "./uml";
import { MAX_ARROW_LABEL, type ArrowShape } from "./arrow";
import { ICON_PATH, MAX_ICON_LABEL, MAX_ICON_PATH, MAX_ICON_SIZE, MIN_ICON_SIZE, type IconShape } from "./icon";
import { MAX_SHAPE_LABEL, STYLE_KEYS, styleFor, type Style } from "./style";
import { MAX_SEQUENCE_CHARS, MAX_SEQUENCE_TITLE, type SequenceShape } from "./sequence";
import { CLASS_KINDS, DEFAULT_CLASS_WIDTH, MAX_LABEL_LENGTH, MAX_LINE_LENGTH, MAX_MEMBERS, MAX_NAME_LENGTH, RELATIONS, clampClassWidth } from "./uml";

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };

export type Shape = ({
    type: "rect";
    x: number;
    y: number;
    width: number;
    height: number;
    /** The words inside it. */
    label?: string;
} | {
    type: "circle";
    centerX: number;
    centerY: number;
    radius: number;
    label?: string;
} | {
    type: "pencil";
    points: Point[];
} | {
    type: "text";
    text: string;
    x: number;
    y: number;
} | {
    type: "line";
    startX: number;
    startY: number;
    endX: number;
    endY: number;
} | {
    type: "image";
    /** The picture itself, as an address that starts with data: */
    data?: string;
    /** Or the name of a picture in the store of the server. It belongs to the room of the board. See pictures.ts. */
    picture?: string;
    /** Only in the copy of someone's data: where to load it from. */
    pictureUrl?: string;
    x: number;
    y: number;
    width: number;
    height: number;
} | ArrowShape | ClassShape | ConnectorShape | SequenceShape | IconShape) & { id: string; color?: string } & Style;

/** The server only accepts these. */
const SHAPE_ID = /^[A-Za-z0-9-]{1,64}$/;

export function newShapeId(): string {
    return Math.random().toString(36).substring(2, 11).padEnd(9, "0");
}

export const cloneShape = <T extends Shape>(shape: T): T => JSON.parse(JSON.stringify(shape));

/** Moves a shape in place. Connectors have no position of their own, so they stay as they are. Joined ends of arrows go back when they are aimed. */
export function moveShape(shape: Shape, dx: number, dy: number): void {
    switch (shape.type) {
        case "circle":
            shape.centerX += dx;
            shape.centerY += dy;
            return;
        case "line":
        case "arrow":
            shape.startX += dx;
            shape.startY += dy;
            shape.endX += dx;
            shape.endY += dy;
            return;
        case "pencil":
            shape.points.forEach(p => { p.x += dx; p.y += dy; });
            return;
        case "connector":
            return;
        default:
            shape.x += dx;
            shape.y += dy;
    }
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const lines = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every(line => typeof line === "string")
        ? v.slice(0, MAX_MEMBERS).map(line => line.slice(0, MAX_LINE_LENGTH))
        : null;
const label = (v: unknown) => typeof v === "string" && v ? v.slice(0, MAX_LABEL_LENGTH) : undefined;

const NUMBER_FIELDS: Record<string, string[]> = {
    rect: ["x", "y", "width", "height"],
    image: ["x", "y", "width", "height"],
    circle: ["centerX", "centerY", "radius"],
    line: ["startX", "startY", "endX", "endY"],
    arrow: ["startX", "startY", "endX", "endY"],
    text: ["x", "y"],
    class: ["x", "y"],
    sequence: ["x", "y"],
    icon: ["x", "y", "size"],
    pencil: [],
    connector: []
};

/**
 * Checks a shape that came from storage or another person. Returns null when it
 * could not be drawn safely: one bad shape must never stop the rest of the board.
 */
export function parseShape(raw: unknown, fallbackId?: string): Shape | null {
    if (typeof raw !== "object" || raw === null) return null;
    const shape = raw as Record<string, unknown>;
    const id = shape.id || fallbackId;
    if (typeof id !== "string" || typeof shape.type !== "string") return null;

    if (!Object.hasOwn(NUMBER_FIELDS, shape.type)) return null;
    if (!NUMBER_FIELDS[shape.type].every(field => isNumber(shape[field]))) return null;

    const result: Record<string, unknown> = { ...shape, id };
    if (typeof shape.color !== "string") delete result.color;
    for (const key of STYLE_KEYS) delete result[key];
    Object.assign(result, styleFor(shape.type, shape));

    /** Words that a shape can do without. */
    const words = (max: number) => {
        const text = typeof shape.label === "string" ? shape.label.trim().slice(0, max) : "";
        if (text) result.label = text;
        else delete result.label;
    };

    switch (shape.type) {
        case "rect":
        case "circle":
            if (shape.type === "circle" && (shape.radius as number) < 0) return null;
            words(MAX_SHAPE_LABEL);
            break;
        case "arrow":
            // Dropped one by one, because an arrow can do without them
            for (const end of ["fromId", "toId"]) if (typeof shape[end] !== "string" || !SHAPE_ID.test(shape[end])) delete result[end];
            words(MAX_ARROW_LABEL);
            break;
        case "text":
            if (typeof shape.text !== "string") return null;
            break;
        case "image":
            // One of the two. What is in the drawing cannot get lost, so it counts first.
            if (typeof shape.data === "string") delete result.picture;
            else if (typeof shape.picture === "string" && PICTURE_ID.test(shape.picture)) delete result.data;
            else return null;
            break;
        case "pencil":
            if (!Array.isArray(shape.points) || !shape.points.every(p => isNumber(p?.x) && isNumber(p?.y))) return null;
            break;
        case "class": {
            const fields = lines(shape.fields);
            const methods = lines(shape.methods);
            if (!fields || !methods || typeof shape.name !== "string") return null;
            if (!CLASS_KINDS.some(k => k.kind === shape.kind)) return null;
            result.name = shape.name.slice(0, MAX_NAME_LENGTH);
            result.fields = fields;
            result.methods = methods;
            result.width = clampClassWidth(isNumber(shape.width) ? shape.width : DEFAULT_CLASS_WIDTH);
            break;
        }
        case "sequence":
            if (typeof shape.title !== "string" || typeof shape.text !== "string") return null;
            result.title = shape.title.slice(0, MAX_SEQUENCE_TITLE);
            result.text = shape.text.slice(0, MAX_SEQUENCE_CHARS);
            break;
        case "icon":
            if (typeof shape.path !== "string" || shape.path.length > MAX_ICON_PATH || !ICON_PATH.test(shape.path)) return null;
            result.size = Math.min(MAX_ICON_SIZE, Math.max(MIN_ICON_SIZE, shape.size as number));
            result.label = typeof shape.label === "string" ? shape.label.slice(0, MAX_ICON_LABEL) : "";
            if (shape.line !== true) delete result.line;
            break;
        case "connector":
            if (typeof shape.fromId !== "string" || typeof shape.toId !== "string") return null;
            if (!RELATIONS.some(r => r.relation === shape.relation)) return null;
            result.fromLabel = label(shape.fromLabel);
            result.toLabel = label(shape.toLabel);
            break;
    }
    return result as Shape;
}

/** Reads saved rows one at a time, skipping any that cannot be used. */
export function shapesFromRows(rows: unknown): Shape[] {
    if (!Array.isArray(rows)) return [];
    const shapes: Shape[] = [];
    for (const row of rows) {
        try {
            // The oldest rows have no shape id. The row number gives everyone the same one.
            const shape = parseShape(JSON.parse(row.message)?.shape, `row-${row.id}`);
            if (shape) shapes.push(shape);
        } catch {
            console.warn("Skipped an unreadable shape", row?.id);
        }
    }
    return shapes;
}
