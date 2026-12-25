import { outlineOf } from "../draw/arrow";
import type { Shape } from "../draw/shapes";
import { sequenceToText } from "../draw/sequence";
import { boxContains, type Relation } from "../draw/uml";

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

const MAX_NAME = 80;

/** Arrows that are joined at both ends, such as "Client -> Load balancer (HTTP)". */
function arrowsToText(shapes: Shape[]): string {
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    const joined = shapes.flatMap((shape) => {
        const from = shape.type === "arrow" && byId.get(shape.fromId ?? ""), to = shape.type === "arrow" && byId.get(shape.toId ?? "");
        return from && to ? [{ from, to, label: oneLine(shape.label ?? "") }] : [];
    });
    if (joined.length === 0) return "";

    const written = textInShapes(shapes);
    const names = new Map<string, string>(), used = new Map<string, number>();
    const nameOf = (shape: Shape) => {
        let name = names.get(shape.id);
        if (name) return name;
        const plain = (oneLine(ownName(shape) ?? written.get(shape.id) ?? "") || KINDS[shape.type] || "Shape").slice(0, MAX_NAME);
        const count = (used.get(plain) ?? 0) + 1;
        used.set(plain, count);
        names.set(shape.id, name = count > 1 ? `${plain} #${count}` : plain);
        return name;
    };
    return ["Arrows:", ...joined.map(({ from, to, label }) => `${nameOf(from)} -> ${nameOf(to)}${label && ` (${label})`}`)].join("\n");
}

const KINDS: Partial<Record<Shape["type"], string>> = { rect: "Box", circle: "Circle", icon: "Icon", image: "Picture", class: "Unnamed" };
const ownName = (shape: Shape) => shape.type === "class" ? shape.name : shape.type === "icon" ? shape.label : shape.type === "text" ? shape.text
    : shape.type === "rect" || shape.type === "circle" ? shape.label : undefined;

/** The words in each rectangle and circle. A text belongs to the smallest one around it, and the text at the top is the name. */
function textInShapes(shapes: Shape[]): Map<string, string> {
    const holders = shapes.flatMap((shape) => {
        const box = (shape.type === "rect" || shape.type === "circle") && outlineOf(shape);
        return box ? [{ id: shape.id, box }] : [];
    }).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
    const words = new Map<string, { text: string; y: number }>();
    for (const shape of shapes) {
        const box = shape.type === "text" && outlineOf(shape);
        if (!box || !oneLine(shape.text)) continue;
        const holder = holders.find((h) => boxContains(h.box, { x: box.x + box.width / 2, y: box.y + box.height / 2 }));
        if (holder && shape.y < (words.get(holder.id)?.y ?? Infinity)) words.set(holder.id, { text: shape.text, y: shape.y });
    }
    return new Map([...words].map(([id, { text }]) => [id, text]));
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
