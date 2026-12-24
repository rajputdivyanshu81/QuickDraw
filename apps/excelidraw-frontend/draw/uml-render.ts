import { BOX_PADDING, FONT_SIZE, ROW_HEIGHT, layoutClass, type ClassRow, type ClassShape, type ConnectorPath } from "./uml";
import type { Point } from "./shapes";
import { inkOn } from "./ink";

const FONT_FAMILY = "Consolas, Menlo, 'DejaVu Sans Mono', monospace";

const rowFont = (row: ClassRow) =>
    `${row.italic ? "italic " : ""}${row.style === "name" ? "bold " : ""}${row.style === "stereotype" ? FONT_SIZE - 2 : FONT_SIZE}px ${FONT_FAMILY}`;

function trace(ctx: CanvasRenderingContext2D, points: Point[], closed = false) {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    if (closed) ctx.closePath();
}

export function drawClass(ctx: CanvasRenderingContext2D, shape: ClassShape & { color?: string }, backgroundColor: string) {
    const { x, y, width, height, rows, dividers } = layoutClass(shape);
    const color = inkOn(backgroundColor, shape.color);
    // Other tools measure text with whatever font was set last, so leave the context as it was
    ctx.save();
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.lineWidth = 1;
    for (const top of dividers) {
        trace(ctx, [{ x, y: top }, { x: x + width, y: top }]);
        ctx.stroke();
    }

    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    for (const row of rows) {
        ctx.font = rowFont(row);
        ctx.textAlign = row.style === "member" ? "left" : "center";
        ctx.fillText(row.text, row.style === "member" ? x + BOX_PADDING : x + width / 2, row.top + ROW_HEIGHT / 2);
    }
    ctx.restore();
}

export function drawConnector(ctx: CanvasRenderingContext2D, path: ConnectorPath, savedColor: string | undefined, backgroundColor: string) {
    const color = inkOn(backgroundColor, savedColor);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(path.dashed ? [7, 5] : []);
    trace(ctx, path.points);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const head of path.heads) {
        trace(ctx, head.points, head.closed);
        if (head.fill !== "none") {
            ctx.fillStyle = head.fill === "color" ? color : backgroundColor;
            ctx.fill();
        }
        ctx.stroke();
    }
    ctx.font = `${FONT_SIZE}px ${FONT_FAMILY}`;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    for (const label of path.labels) {
        ctx.textAlign = label.align;
        ctx.fillText(label.text, label.x, label.y);
    }
    ctx.restore();
}
