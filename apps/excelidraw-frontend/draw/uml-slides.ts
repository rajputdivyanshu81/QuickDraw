/** Turns UML shapes into the simple pieces the PowerPoint endpoint knows how to draw. */
import type { Box, Point, Shape } from "./shapes";
import { SEQUENCE_FONT_SIZE, SEQUENCE_TITLE_SIZE, layoutSequence, type TextBox } from "./sequence";
import { BOX_PADDING, CHAR_WIDTH, FONT_SIZE, ROW_HEIGHT, layoutClass, type ConnectorPath } from "./uml";

export type SlideElement =
    | { type: "rect"; x: number; y: number; width: number; height: number; color: string }
    | { type: "path"; points: Point[]; closed: boolean; fill: "none" | "background" | "color"; dashed: boolean; color: string }
    | {
        type: "label"; text: string; x: number; y: number; width: number; height: number;
        fontSize: number; bold: boolean; italic: boolean; align: "left" | "center" | "right"; color: string;
        /** Class diagrams and arrows are in Consolas, which is the usual one. */
        font?: "Arial";
    };

/** `origin` is the top left corner of the captured area. */
export function umlSlideElements(shape: Shape, path: ConnectorPath | undefined, origin: Point): SlideElement[] {
    const color = shape.color || "black";
    const move = (p: Point): Point => ({ x: p.x - origin.x, y: p.y - origin.y });
    const line = (points: Point[], dashed = false): SlideElement =>
        ({ type: "path", points: points.map(move), closed: false, fill: "none", dashed, color });
    const label = (text: string, box: Box, align: "left" | "center" | "right", style = { bold: false, italic: false, fontSize: FONT_SIZE }): SlideElement =>
        ({ type: "label", text, ...box, ...move(box), align, ...style, color });

    if (shape.type === "class") {
        const { x, y, width, height, rows, dividers } = layoutClass(shape);
        return [
            { type: "rect", ...move({ x, y }), width, height, color },
            ...dividers.map(top => line([{ x, y: top }, { x: x + width, y: top }])),
            ...rows.filter(row => row.text).map(row => label(
                row.text,
                { x: x + BOX_PADDING, y: row.top, width: width - 2 * BOX_PADDING, height: ROW_HEIGHT },
                row.style === "member" ? "left" : "center",
                { bold: row.style === "name", italic: row.italic, fontSize: row.style === "stereotype" ? FONT_SIZE - 2 : FONT_SIZE }
            ))
        ];
    }

    if (shape.type === "sequence") {
        const { title, heads, lifelines, steps, x, y, width, height } = layoutSequence(shape);
        const style = { bold: false, italic: false, fontSize: SEQUENCE_FONT_SIZE };
        const box = ({ width, height, ...at }: Box): SlideElement => ({ type: "rect", ...move(at), width, height, color });
        const words = ({ text, x, y, width, height }: TextBox, align: "left" | "center" = "center", look = style) =>
            label(text, { x, y, width, height }, align, look);
        return [
            box({ x, y, width, height }),
            ...(title ? [words(title, "left", { ...style, bold: true, fontSize: SEQUENCE_TITLE_SIZE })] : []),
            ...lifelines.map(l => line([{ x: l.x, y: l.top }, { x: l.x, y: l.bottom }])),
            ...heads.flatMap(head => [box(head), words(head, "center", { ...style, bold: true })]),
            ...steps.flatMap(({ arrow, reply, label: text, result }): SlideElement[] => {
                const tip = arrow[arrow.length - 1];
                const back = tip.x > arrow[arrow.length - 2].x ? -13 : 13;
                const head = [{ x: tip.x + back, y: tip.y - 6 }, tip, { x: tip.x + back, y: tip.y + 6 }].map(move);
                return [
                    line(arrow, reply),
                    { type: "path", points: head, closed: !reply, fill: reply ? "none" : "color", dashed: false, color },
                    ...(text ? [words(text, arrow.length > 2 ? "left" : "center")] : []),
                    ...(result ? [box(result), words(result)] : [])
                ];
            })
        ];
    }

    if (!path) return [];
    return [
        line(path.points, path.dashed),
        ...path.heads.map((head): SlideElement =>
            ({ type: "path", points: head.points.map(move), closed: head.closed, fill: head.fill, dashed: false, color })),
        ...path.labels.map(({ text, x, y, align }) => {
            const width = text.length * CHAR_WIDTH + 4;
            return label(text, { x: align === "right" ? x - width : x, y: y - ROW_HEIGHT / 2, width, height: ROW_HEIGHT }, align);
        })
    ];
}
