import { boxesAround, outlineOf, shapeFinder, type ArrowShape } from "../draw/arrow";
import type { Point, Shape } from "../draw/shapes";
import { sequenceToText } from "../draw/sequence";
import type { Relation } from "../draw/uml";

const PHRASES: Record<Relation, string> = {
    association: "is associated with",
    aggregation: "has (aggregation)",
    composition: "owns (composition)",
    inheritance: "extends",
    implementation: "implements",
    dependency: "depends on"
};

// Names come from the board, so keep each on one line
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Describes the class and sequence diagrams and the joined arrows on a board, for the AI. Empty if there are none. */
export function diagramToText(shapes: Shape[]): string {
    const flows = shapes.flatMap((shape) => (shape.type === "sequence" && sequenceToText(shape)) || []);
    return [classesToText(shapes), arrowsToText(shapes), ...flows].filter(Boolean).join("\n\n");
}

/** How far outside a shape an arrow can end and still mean it, when nobody joined them. */
const REACHES = [10, 25, 50];

/**
 * All that is on a board, for the AI interviewer. Only empty when the board is, so that nobody takes a box without an
 * arrow for an empty board. What words cannot show is counted in the first line, because a long text loses its end.
 */
export function boardToText(shapes: Shape[]): string {
    const byId = new Map(shapes.map((shape) => [shape.id, shape])), find = shapeFinder(shapes, REACHES);
    const written = textInShapes(shapes), nameOf = namer(written);
    const named = new Set<Shape>();
    const name = (shape: Shape | undefined) => {
        if (!shape) return "(nothing)";
        named.add(shape);
        return nameOf(shape);
    };

    /** The shape it is joined to, or the one that it almost touches. */
    const at = (joined: string | undefined, here: Point, other: Point) => byId.get(joined ?? "") ?? byId.get(find(here, other) ?? "");

    const counts = new Map<string, number>();
    const count = (what: string) => counts.set(what, (counts.get(what) ?? 0) + 1);
    const arrows: string[] = [], lines: string[] = [], flows: string[] = [];
    for (const shape of shapes) {
        if (shape.type === "arrow" || shape.type === "line") {
            const { fromId, toId, label }: Partial<ArrowShape> = shape.type === "arrow" ? shape : {};
            const start = { x: shape.startX, y: shape.startY }, end = { x: shape.endX, y: shape.endY };
            const from = at(fromId, start, end);
            let to = at(toId, end, start);
            // Only people make a loop. A loose end beside its own shape leads nowhere.
            if (to === from && fromId !== toId) to = undefined;
            const words = oneLine(label ?? "");
            if (shape.type === "arrow" ? !from && !to && !words : !from || !to) count(`loose ${shape.type}`);
            else if (shape.type === "line") lines.push(`${name(from)} - ${name(to)}`);
            else arrows.push(`${name(from)} -> ${name(to)}${words && ` (${words})`}`);
        } else if (shape.type === "sequence") {
            const title = oneLine(shape.title);
            flows.push(sequenceToText(shape) || `Sequence${title && ` "${title}"`}: no steps yet`);
        } else if (shape.type === "image") {
            if (outlineOf(shape)) count("picture");
        } else if (shape.type === "pencil" && shape.points.length > 1) {
            count("freehand stroke"); // one point is a click, which nobody can see
        }
    }

    const inShapes = new Set([...written.values()].flat());
    const alone: string[] = [], more: string[] = [], unnamed = new Map<string, number>();
    for (const shape of shapes) {
        if (shape.type === "text" ? inShapes.has(shape) || !oneLine(shape.text)
            : shape.type !== "icon" && ((shape.type !== "rect" && shape.type !== "circle") || !outlineOf(shape))) continue;
        const words = [ownName(shape), ...(written.get(shape.id) ?? []).map(({ text }) => text)].flatMap((text) => oneLine(text ?? "") || []);
        const isLong = !!words[0] && words[0].length > MAX_NAME;
        if (named.has(shape)) {
            const rest = isLong ? words : words.slice(1);
            if (rest.length > 0) more.push(`${nameOf(shape)}: ${rest.join("; ")}`);
        } else if (words.length === 0) {
            const kind = shape.type === "rect" ? "box" : shape.type;
            unnamed.set(kind, (unnamed.get(kind) ?? 0) + 1);
        } else alone.push([isLong ? words[0] : nameOf(shape), words.slice(1).join("; ")].filter(Boolean).join(": "));
    }
    for (const [kind, n] of unnamed) alone.push(`${several(n, kind)} without a name`);

    const part = (title: string, texts: string[]) => (texts.length ? [title, ...texts].join("\n") : "");
    return [
        counts.size > 0 && `Only counted, because words cannot show it: ${[...counts].map(([what, n]) => several(n, what)).join(", ")}`,
        classesToText(shapes),
        part("Arrows:", arrows),
        part("Lines:", lines),
        ...flows,
        part("Not joined to anything:", alone),
        part("More words in these shapes:", more),
    ].filter(Boolean).join("\n\n");
}

const several = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : what === "box" ? "es" : "s"}`;

const MAX_NAME = 80;

/** Arrows that are joined at both ends, such as "Client -> Load balancer (HTTP)". */
function arrowsToText(shapes: Shape[]): string {
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    const joined = shapes.flatMap((shape) => {
        const from = shape.type === "arrow" && byId.get(shape.fromId ?? ""), to = shape.type === "arrow" && byId.get(shape.toId ?? "");
        return from && to ? [{ from, to, label: oneLine(shape.label ?? "") }] : [];
    });
    if (joined.length === 0) return "";

    const nameOf = namer(textInShapes(shapes));
    return ["Arrows:", ...joined.map(({ from, to, label }) => `${nameOf(from)} -> ${nameOf(to)}${label && ` (${label})`}`)].join("\n");
}

/** Gives each shape one name: the words in it, or what it is. The second with the same name gets a number. */
function namer(written: Map<string, TextShape[]>) {
    const names = new Map<string, string>(), used = new Map<string, number>();
    return (shape: Shape) => {
        let name = names.get(shape.id);
        if (name) return name;
        const plain = (oneLine(ownName(shape) ?? written.get(shape.id)?.[0]?.text ?? "") || KINDS[shape.type] || "Shape").slice(0, MAX_NAME);
        const count = (used.get(plain) ?? 0) + 1;
        used.set(plain, count);
        names.set(shape.id, name = count > 1 ? `${plain} #${count}` : plain);
        return name;
    };
}

type TextShape = Extract<Shape, { type: "text" }>;
const KINDS: Partial<Record<Shape["type"], string>> = { rect: "Box", circle: "Circle", icon: "Icon", image: "Picture", class: "Unnamed" };
const ownName = (shape: Shape) => shape.type === "class" ? shape.name : shape.type === "icon" ? shape.label : shape.type === "text" ? shape.text
    : shape.type === "rect" || shape.type === "circle" ? shape.label : undefined;

/** The words in each rectangle and circle, from top to bottom. A text belongs to the smallest one around it, and the text at the top is the name. */
function textInShapes(shapes: Shape[]): Map<string, TextShape[]> {
    const holders = shapes.flatMap((shape) => {
        const box = (shape.type === "rect" || shape.type === "circle") && outlineOf(shape);
        return box ? [{ id: shape.id, box }] : [];
    }).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
    const around = boxesAround(holders.map(({ box }) => box));
    const words = new Map<string, TextShape[]>();
    for (const shape of shapes) {
        const box = shape.type === "text" && outlineOf(shape);
        if (!box || !oneLine(shape.text)) continue;
        const holder = holders[around({ x: box.x + box.width / 2, y: box.y + box.height / 2 })[0] ?? -1];
        if (!holder) continue;
        const others = words.get(holder.id);
        if (others) others.push(shape);
        else words.set(holder.id, [shape]);
    }
    for (const texts of words.values()) texts.sort((a, b) => a.y - b.y);
    return words;
}

function classesToText(shapes: Shape[]): string {
    const names = new Map<string, string>();
    const classes: string[] = [];
    for (const shape of shapes) {
        if (shape.type !== "class") continue;
        const name = oneLine(shape.name) || "Unnamed";
        names.set(shape.id, name);
        classes.push([
            `${shape.kind === "abstract" ? "abstract class" : shape.kind} ${name}`,
            ...(shape.fields.length ? [`  ${shape.kind === "enum" ? "values" : "fields"}: ${shape.fields.map(oneLine).join("; ")}`] : []),
            ...(shape.methods.length ? [`  methods: ${shape.methods.map(oneLine).join("; ")}`] : [])
        ].join("\n"));
    }
    if (classes.length === 0) return "";

    const relationships: string[] = [];
    for (const shape of shapes) {
        if (shape.type !== "connector") continue;
        const from = names.get(shape.fromId);
        const to = names.get(shape.toId);
        if (!from || !to) continue; // its box was deleted, so it is not on the board either
        const ends = shape.fromLabel || shape.toLabel
            ? ` [${oneLine(shape.fromLabel ?? "") || "-"} to ${oneLine(shape.toLabel ?? "") || "-"}]` : "";
        relationships.push(`${from} ${PHRASES[shape.relation]} ${to}${ends}`);
    }
    return [
        "Classes:", ...classes,
        ...(relationships.length ? ["", "Relationships:", ...relationships] : [])
    ].join("\n");
}
