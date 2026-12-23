/** Turns UML shapes into the simple pieces the PowerPoint endpoint knows how to draw. */
import type { Box, Point, Shape } from "./shapes";
import { BOX_PADDING, CHAR_WIDTH, FONT_SIZE, ROW_HEIGHT, layoutClass, type ConnectorPath } from "./uml";

export type SlideElement =
    | { type: "rect"; x: number; y: number; width: number; height: number; color: string }
    | { type: "path"; points: Point[]; closed: boolean; fill: "none" | "background" | "color"; dashed: boolean; color: string }
    | {
        type: "label"; text: string; x: number; y: number; width: number; height: number;
        fontSize: number; bold: boolean; italic: boolean; align: "left" | "center" | "right"; color: string;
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
