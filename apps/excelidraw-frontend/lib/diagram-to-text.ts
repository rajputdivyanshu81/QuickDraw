import type { Shape } from "../draw/shapes";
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

/** Describes the class diagram on a board in a few lines, for the AI interviewer. Empty if there is none. */
export function diagramToText(shapes: Shape[]): string {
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
