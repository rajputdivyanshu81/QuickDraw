import { SEQUENCE_FONT_SIZE, SEQUENCE_TITLE_SIZE, layoutSequence, type SequenceShape, type TextBox } from "./sequence";
import type { Point } from "./shapes";
import { inkOn } from "./ink";

const FONT_FAMILY = "Consolas, Menlo, 'DejaVu Sans Mono', monospace";
const HEAD_LENGTH = 13;
const HEAD_HALF_WIDTH = 6;

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
}

export function drawSequence(ctx: CanvasRenderingContext2D, shape: SequenceShape & { color?: string }, backgroundColor: string) {
    const layout = layoutSequence(shape);
    const color = inkOn(backgroundColor, shape.color);

    // The width limit squeezes letters that are wider than measured, such as Chinese or emoji
    const write = (box: TextBox, align: "left" | "center" = "center") => {
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.fillText(box.text, align === "left" ? box.x : box.x + box.width / 2, box.y + box.height / 2 + 1, box.width);
    };
    const clear = (box: TextBox) => {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(box.x, box.y, box.width, box.height);
    };

    // Other tools measure text with whatever font was set last, so leave the context as it was
    ctx.save();
    ctx.setLineDash([]);
    ctx.textBaseline = "middle";
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(layout.x, layout.y, layout.width, layout.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.4;
    ctx.strokeRect(layout.x, layout.y, layout.width, layout.height);
    ctx.lineWidth = 1.5;
    for (const { x, top, bottom } of layout.lifelines) {
        trace(ctx, [{ x, y: top }, { x, y: bottom }]);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.font = `bold ${SEQUENCE_TITLE_SIZE}px ${FONT_FAMILY}`;
    if (layout.title) write(layout.title, "left");
    ctx.font = `bold ${SEQUENCE_FONT_SIZE}px ${FONT_FAMILY}`;
    ctx.lineWidth = 2;
    for (const head of layout.heads) {
        clear(head);
        ctx.strokeRect(head.x, head.y, head.width, head.height);
        write(head);
    }

    ctx.font = `${SEQUENCE_FONT_SIZE}px ${FONT_FAMILY}`;
    if (layout.empty) write(layout.empty);
    for (const { arrow, reply, label, result } of layout.steps) {
        const tip = arrow[arrow.length - 1];
        const back = tip.x > arrow[arrow.length - 2].x ? -HEAD_LENGTH : HEAD_LENGTH;
        // A line that ran to the tip would blunt the filled head
        ctx.setLineDash(reply ? [8, 6] : []);
        trace(ctx, reply ? arrow : [...arrow.slice(0, -1), { x: tip.x + back, y: tip.y }]);
        ctx.stroke();
        ctx.setLineDash([]);
        trace(ctx, [{ x: tip.x + back, y: tip.y - HEAD_HALF_WIDTH }, tip, { x: tip.x + back, y: tip.y + HEAD_HALF_WIDTH }]);
        if (reply) ctx.stroke();
        else {
            ctx.fillStyle = color;
            ctx.fill();
        }

        if (label) {
            clear(label);
            write(label, arrow.length > 2 ? "left" : "center");
        }
        if (result) {
            clear(result);
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.1;
            ctx.fillRect(result.x, result.y, result.width, result.height);
            ctx.globalAlpha = 1;
            ctx.lineWidth = 1;
            ctx.strokeRect(result.x, result.y, result.width, result.height);
            ctx.lineWidth = 2;
            write(result);
        }
    }
    ctx.restore();
}
