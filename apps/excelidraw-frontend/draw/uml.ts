/**
 * UML class boxes and connectors: data and geometry only, no canvas.
 *
 * Direction: a connector runs from the class that depends on, extends or owns
 * the other one. So `toId` is the parent, interface or part, and `fromId` is the
 * child, implementer or whole. Drawing, text and the toolbar hints all follow this.
 */
import type { Box, Point, Shape } from "./shapes";

export type ClassKind = "class" | "interface" | "abstract" | "enum";
export type Relation = "association" | "aggregation" | "composition" | "inheritance" | "implementation" | "dependency";

export type ClassShape = {
    type: "class";
    kind: ClassKind;
    name: string;
    /** Attributes, or the values of an enum. One plain line of text each. */
    fields: string[];
    methods: string[];
    x: number;
    y: number;
    width: number;
};

/** Has no position: it is worked out from the two boxes, so the line stays attached. */
export type ConnectorShape = {
    type: "connector";
    fromId: string;
    toId: string;
    relation: Relation;
    fromLabel?: string;
    toLabel?: string;
};

export type ClassContent = Pick<ClassShape, "kind" | "name" | "fields" | "methods">;
export type ConnectorContent = Pick<ConnectorShape, "relation" | "fromLabel" | "toLabel">;
type Placed<T> = T & { id: string; color?: string };

export const CLASS_KINDS: { kind: ClassKind; name: string; stereotype?: string }[] = [
    { kind: "class", name: "Class" },
    { kind: "interface", name: "Interface", stereotype: "«interface»" },
    { kind: "abstract", name: "Abstract", stereotype: "«abstract»" },
    { kind: "enum", name: "Enum", stereotype: "«enumeration»" }
];

export type Head = "none" | "triangle" | "arrow" | "diamond-hollow" | "diamond-filled";

export const RELATIONS: { relation: Relation; name: string; hint: string; dashed: boolean; fromHead: Head; toHead: Head }[] = [
    { relation: "association", name: "Association", hint: "Drag from one class to the other", dashed: false, fromHead: "none", toHead: "none" },
    { relation: "aggregation", name: "Aggregation", hint: "Drag from the whole to the part", dashed: false, fromHead: "diamond-hollow", toHead: "none" },
    { relation: "composition", name: "Composition", hint: "Drag from the whole to the part it owns", dashed: false, fromHead: "diamond-filled", toHead: "none" },
    { relation: "inheritance", name: "Inheritance", hint: "Drag from the child to the parent", dashed: false, fromHead: "none", toHead: "triangle" },
    { relation: "implementation", name: "Implementation", hint: "Drag from the class to the interface", dashed: true, fromHead: "none", toHead: "triangle" },
    { relation: "dependency", name: "Dependency", hint: "Drag from the user to the class it uses", dashed: true, fromHead: "none", toHead: "arrow" }
];

export const MAX_MEMBERS = 100;
export const MAX_LINE_LENGTH = 200;
export const MAX_NAME_LENGTH = 100;
export const MAX_LABEL_LENGTH = 40;

export const DEFAULT_CLASS_WIDTH = 180;
export const MIN_CLASS_WIDTH = 100;
const MAX_CLASS_WIDTH = 1000;
const MAX_AUTO_WIDTH = 480;

export const FONT_SIZE = 13;
export const ROW_HEIGHT = 18;
export const BOX_PADDING = 8;
const COMPARTMENT_PADDING = 5;
/** Boxes use a monospace font, so text can be measured without a canvas. */
export const CHAR_WIDTH = FONT_SIZE * 0.62;

export const clampClassWidth = (width: number) => Math.min(MAX_CLASS_WIDTH, Math.max(MIN_CLASS_WIDTH, width));

/** A width that shows every line in full, within reason. Never narrower than `atLeast`. */
export function widthFor(content: ClassContent, atLeast: number): number {
    const longest = Math.max(content.name.length, ...[...content.fields, ...content.methods].map(line => line.length));
    const needed = Math.min(MAX_AUTO_WIDTH, Math.ceil(longest * CHAR_WIDTH + 2 * BOX_PADDING));
    return clampClassWidth(Math.max(atLeast, needed));
}

export type ClassRow = { text: string; style: "stereotype" | "name" | "member"; italic: boolean; top: number };

/** Everything needed to draw a class box. Row and divider positions are absolute. */
export function layoutClass(shape: ClassShape): Box & { rows: ClassRow[]; dividers: number[] } {
    const maxChars = Math.max(1, Math.floor((shape.width - 2 * BOX_PADDING) / CHAR_WIDTH));
    const fit = (text: string) => text.length > maxChars ? text.slice(0, maxChars - 1) + "…" : text;
    const rows: ClassRow[] = [];
    const dividers: number[] = [];
    let top = shape.y + COMPARTMENT_PADDING;

    const addRow = (text: string, style: ClassRow["style"], italic = false) => {
        rows.push({ text: fit(text), style, italic, top });
        top += ROW_HEIGHT;
    };
    const addCompartment = (members: string[]) => {
        top += COMPARTMENT_PADDING;
        dividers.push(top);
        top += COMPARTMENT_PADDING;
        members.forEach(member => addRow(member, "member"));
    };

    const stereotype = CLASS_KINDS.find(k => k.kind === shape.kind)?.stereotype;
    if (stereotype) addRow(stereotype, "stereotype");
    addRow(shape.name, "name", shape.kind === "abstract");
    addCompartment(shape.fields);
    if (shape.kind !== "enum" || shape.methods.length > 0) addCompartment(shape.methods);

    return { x: shape.x, y: shape.y, width: shape.width, height: top + COMPARTMENT_PADDING - shape.y, rows, dividers };
}

export function classBox(shape: ClassShape): Box {
    const { x, y, width, height } = layoutClass(shape);
    return { x, y, width, height };
}

export const boxContains = (box: Box, p: Point) =>
    p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;

/** The topmost class box under a point. */
export function classAt(shapes: Shape[], p: Point): Placed<ClassShape> | null {
    for (let i = shapes.length - 1; i >= 0; i--) {
        const shape = shapes[i];
        if (shape.type === "class" && boxContains(classBox(shape), p)) return shape;
    }
    return null;
}

const HEAD_LENGTH = 14;
const HEAD_HALF_WIDTH = 7;
const DIAMOND_LENGTH = 20;
const PARALLEL_GAP = 28;
const LOOP_SIZE = 28;

export type HeadShape = { points: Point[]; fill: "none" | "background" | "color"; closed: boolean };
export type EndLabel = { text: string; x: number; y: number; align: "left" | "right" };

export type ConnectorPath = {
    /** The line, already stopped short of hollow heads so it does not show through them. */
    points: Point[];
    dashed: boolean;
    heads: HeadShape[];
    labels: EndLabel[];
    bounds: Box;
};

/** The part of the line p + t*d (t from 0 to 1) that is inside the box, or null. */
function lineInBox(p: Point, d: Point, box: Box): [number, number] | null {
    let enter = -Infinity;
    let leave = Infinity;
    for (const [start, step, low, high] of [
        [p.x, d.x, box.x, box.x + box.width],
        [p.y, d.y, box.y, box.y + box.height]
    ]) {
        if (Math.abs(step) < 1e-9) {
            if (start < low || start > high) return null;
            continue;
        }
        const a = (low - start) / step;
        const b = (high - start) / step;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
    }
    return enter <= leave ? [enter, leave] : null;
}

/** The same for the circle that fills the box. */
function lineInCircle(p: Point, d: Point, box: Box): [number, number] | null {
    const x = p.x - box.x - box.width / 2;
    const y = p.y - box.y - box.height / 2;
    const a = d.x * d.x + d.y * d.y;
    const b = x * d.x + y * d.y;
    const root = b * b - a * (x * x + y * y - (box.width / 2) ** 2);
    return root < 0 ? null : [(-b - Math.sqrt(root)) / a, (-b + Math.sqrt(root)) / a];
}

/** What a line stops at. It aims at the middle of the box, and does not cross the label either. */
export type Outline = Box & { round?: boolean; label?: Box };

function lineInOutline(p: Point, d: Point, shape: Outline): [number, number] | null {
    const main = shape.round ? lineInCircle(p, d, shape) : lineInBox(p, d, shape);
    const label = main && shape.label && lineInBox(p, d, shape.label);
    return label ? [Math.min(main[0], label[0]), Math.max(main[1], label[1])] : main;
}

/** Straight line between two shapes, edge to edge. Null when they overlap and there is no gap to draw in. */
export function edgeToEdge(from: Outline, to: Outline, offset = 0): [Point, Point] | null {
    const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1) return null;

    const d = { x: b.x - a.x, y: b.y - a.y };
    // Keep the shifted line inside both boxes
    const limit = Math.max(0, Math.min(from.width, from.height, to.width, to.height) / 2 - 4);
    const shift = Math.max(-limit, Math.min(limit, offset));
    const p = { x: a.x - (d.y / length) * shift, y: a.y + (d.x / length) * shift };

    const inFrom = lineInOutline(p, d, from);
    const inTo = lineInOutline(p, d, to);
    if (!inFrom || !inTo || inFrom[1] >= inTo[0]) return null;
    const at = (t: number) => ({ x: p.x + d.x * t, y: p.y + d.y * t });
    return [at(inFrom[1]), at(inTo[0])];
}

/** A loop over the top right corner, for a class linked to itself. */
function selfLoop(box: Box, index: number): Point[] {
    const reach = LOOP_SIZE * (index + 1);
    const inset = Math.min(reach, box.width / 2, box.height / 2);
    const right = box.x + box.width;
    return [
        { x: right, y: box.y + inset },
        { x: right + reach, y: box.y + inset },
        { x: right + reach, y: box.y - reach },
        { x: right - inset, y: box.y - reach },
        { x: right - inset, y: box.y }
    ];
}

/** Head with its tip at `tip`, pointing away from `behind`. `back` is where the line should stop. */
function buildHead(head: Head, tip: Point, behind: Point): { shape: HeadShape; back: Point } | null {
    if (head === "none") return null;
    const room = Math.hypot(tip.x - behind.x, tip.y - behind.y);
    if (room < 1) return null;
    const ux = (tip.x - behind.x) / room;
    const uy = (tip.y - behind.y) / room;
    const at = (along: number, side: number) => ({ x: tip.x - ux * along - uy * side, y: tip.y - uy * along + ux * side });

    if (head === "arrow") {
        return {
            shape: { points: [at(HEAD_LENGTH, HEAD_HALF_WIDTH), tip, at(HEAD_LENGTH, -HEAD_HALF_WIDTH)], fill: "none", closed: false },
            back: tip
        };
    }
    if (head === "triangle") {
        const length = Math.min(HEAD_LENGTH, room);
        return {
            shape: { points: [tip, at(length, HEAD_HALF_WIDTH), at(length, -HEAD_HALF_WIDTH)], fill: "background", closed: true },
            back: at(length, 0)
        };
    }
    const length = Math.min(DIAMOND_LENGTH, room);
    return {
        shape: {
            points: [tip, at(length / 2, HEAD_HALF_WIDTH), at(length, 0), at(length / 2, -HEAD_HALF_WIDTH)],
            fill: head === "diamond-filled" ? "color" : "background",
            closed: true
        },
        back: at(length, 0)
    };
}

/** Puts a label beside the line, just past the head: above flat lines, to the right of steep ones. */
function placeLabel(text: string, tip: Point, behind: Point): EndLabel {
    const length = Math.hypot(tip.x - behind.x, tip.y - behind.y) || 1;
    const ux = (behind.x - tip.x) / length;
    const uy = (behind.y - tip.y) / length;
    if (Math.abs(ux) >= Math.abs(uy)) {
        const along = 6;
        return { text, x: tip.x + ux * along, y: tip.y + uy * along - 13, align: ux >= 0 ? "left" : "right" };
    }
    const along = DIAMOND_LENGTH;
    return { text, x: tip.x + ux * along + 12, y: tip.y + uy * along, align: "left" };
}

export function boundsOf(points: Point[], margin = 0): Box {
    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const x = Math.min(...xs) - margin;
    const y = Math.min(...ys) - margin;
    return { x, y, width: Math.max(...xs) + margin - x, height: Math.max(...ys) + margin - y };
}

function connectorPath(shape: ConnectorShape, points: Point[]): ConnectorPath {
    const style = RELATIONS.find(r => r.relation === shape.relation) ?? RELATIONS[0];
    const line = [...points];
    const last = line.length - 1;
    const heads: HeadShape[] = [];
    const labels: EndLabel[] = [];

    if (shape.fromLabel) labels.push(placeLabel(shape.fromLabel, points[0], points[1]));
    if (shape.toLabel) labels.push(placeLabel(shape.toLabel, points[last], points[last - 1]));

    const start = buildHead(style.fromHead, points[0], points[1]);
    if (start) {
        heads.push(start.shape);
        line[0] = start.back;
    }
    const end = buildHead(style.toHead, points[last], points[last - 1]);
    if (end) {
        heads.push(end.shape);
        line[last] = end.back;
    }
    return {
        points: line,
        dashed: style.dashed,
        heads,
        labels,
        bounds: boundsOf([...points, ...heads.flatMap(h => h.points)], 4)
    };
}

/**
 * Links between the same two shapes, spread out side by side. `offset` is how far each one moves
 * to the side, and `index` is its place among them.
 */
export function sideBySide<T extends { id: string; fromId: string; toId: string }>(links: T[]): { link: T; index: number; offset: number }[] {
    const pairs = new Map<string, T[]>();
    for (const link of links) {
        const key = [link.fromId, link.toId].sort().join("|");
        const pair = pairs.get(key);
        if (pair) pair.push(link);
        else pairs.set(key, [link]);
    }
    return [...pairs.values()].flatMap(pair => {
        // Same order for everyone, whatever order the messages arrived in
        pair.sort((a, b) => (a.id < b.id ? -1 : 1));
        return pair.map((link, index) => {
            // The side flips with direction, so measure it from one fixed end
            const side = link.fromId < link.toId ? 1 : -1;
            return { link, index, offset: side * (index - (pair.length - 1) / 2) * PARALLEL_GAP };
        });
    });
}

/**
 * Where every connector is right now. Connectors that cannot be drawn (a box is
 * missing, or the two boxes overlap) are left out, so callers just skip them.
 */
export function layoutConnectors(shapes: Shape[]): Map<string, ConnectorPath> {
    const paths = new Map<string, ConnectorPath>();
    const connectors = shapes.filter(s => s.type === "connector");
    if (connectors.length === 0) return paths;

    const boxes = new Map<string, Box>();
    for (const shape of shapes) if (shape.type === "class") boxes.set(shape.id, classBox(shape));

    for (const { link, index, offset } of sideBySide(connectors.filter(c => boxes.has(c.fromId) && boxes.has(c.toId)))) {
        const from = boxes.get(link.fromId)!;
        const points = link.fromId === link.toId ? selfLoop(from, index) : edgeToEdge(from, boxes.get(link.toId)!, offset);
        if (points) paths.set(link.id, connectorPath(link, points));
    }
    return paths;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export function isOnConnector(path: ConnectorPath, p: Point, threshold = 8): boolean {
    const onLine = path.points.some((point, i) => i > 0 && distanceToSegment(p, path.points[i - 1], point) <= threshold);
    return onLine || path.heads.some(head => boxContains(boundsOf(head.points, 2), p));
}
