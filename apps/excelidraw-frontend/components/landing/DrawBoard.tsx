"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { ArrowRight, MousePointer2, Pencil, Square, Trash2 } from "lucide-react";
import { sketchArrow, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "./Ink";

type BoardTool = "select" | "pencil" | "rect" | "arrow";
type Point = { x: number; y: number };
type Stroke = { tool: Exclude<BoardTool, "select">; color: string; points: Point[] };

const TOOLS = [
    { id: "select", label: "Pointer", Icon: MousePointer2 },
    { id: "pencil", label: "Pencil", Icon: Pencil },
    { id: "rect", label: "Rectangle", Icon: Square },
    { id: "arrow", label: "Arrow", Icon: ArrowRight },
] as const;

const INKS = [
    { name: "Red", value: "#f0492e" },
    { name: "Teal", value: "#0b6469" },
    { name: "Amber", value: "#d18f0b" },
    { name: "Black", value: "#0e2a2f" },
];

function drawStroke(ctx: CanvasRenderingContext2D, { tool, color, points }: Stroke) {
    const start = points[0];
    const end = points[points.length - 1];
    ctx.strokeStyle = color;
    ctx.beginPath();
    if (tool === "rect") {
        ctx.rect(start.x, start.y, end.x - start.x, end.y - start.y);
    } else if (tool === "arrow") {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        for (const side of [0.5, -0.5]) {
            ctx.moveTo(end.x, end.y);
            ctx.lineTo(end.x - 14 * Math.cos(angle + side), end.y - 14 * Math.sin(angle + side));
        }
    } else {
        ctx.moveTo(start.x, start.y);
        for (const p of points) ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
}

/** A small working whiteboard. Nothing drawn here is saved. */
export default function DrawBoard() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const strokes = useRef<Stroke[]>([]);
    const active = useRef<Stroke | null>(null);
    const frame = useRef(0);
    const [tool, setTool] = useState<BoardTool>("select");
    const [ink, setInk] = useState(INKS[0].value);
    const [hasDrawn, setHasDrawn] = useState(false);

    const requestDraw = useCallback(() => {
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            const canvas = canvasRef.current;
            const ctx = canvas?.getContext("2d");
            if (!canvas || !ctx) return;
            const dpr = window.devicePixelRatio || 1;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.lineWidth = 3;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            strokes.current.forEach((s) => drawStroke(ctx, s));
        });
    }, []);

    useEffect(() => {
        // Touch visitors start on the pointer so that swiping still scrolls the page.
        if (window.matchMedia("(pointer: fine)").matches) setTool("pencil");

        const canvas = canvasRef.current;
        if (!canvas) return;
        const paper = canvas.parentElement!;
        const observer = new ResizeObserver(() => {
            // One canvas pixel per screen pixel. Anything else is stretched and looks blurry.
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(paper.clientWidth * dpr);
            canvas.height = Math.round(paper.clientHeight * dpr);
            canvas.style.width = `${canvas.width / dpr}px`;
            canvas.style.height = `${canvas.height / dpr}px`;
            requestDraw();
        });
        observer.observe(paper);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame.current);
        };
    }, [requestDraw]);

    const pointFrom = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
        const box = e.currentTarget.getBoundingClientRect();
        return { x: e.clientX - box.left, y: e.clientY - box.top };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (tool === "select" || e.button !== 0 || active.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        active.current = { tool, color: ink, points: [pointFrom(e)] };
        strokes.current.push(active.current);
        setHasDrawn(true);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const stroke = active.current;
        if (!stroke) return;
        const point = pointFrom(e);
        if (stroke.tool === "pencil") stroke.points.push(point);
        else stroke.points = [stroke.points[0], point];
        requestDraw();
    };

    const endStroke = () => {
        active.current = null;
    };

    const clearBoard = () => {
        strokes.current = [];
        active.current = null;
        setHasDrawn(false);
        requestDraw();
    };

    const sheetRef = useRef<HTMLDivElement>(null);
    const inView = useInView(sheetRef, { once: true, amount: 0.3 });

    return (
        <div className="qd-slab qd-sheet qd-drawboard">
            <div ref={sheetRef} className="qd-drawboard-paper" data-play={inView || undefined}>
                <svg viewBox="0 0 580 262" role="img" aria-label="A board with an app wireframe, a flowchart and a star. You can draw over it.">
                    {/* Wireframe */}
                    <Ink d={sketchRect(20, 44, 118, 196, 3)} at={0.2} />
                    <Ink tone="paper" width={2} d={sketchRect(34, 60, 90, 56, 5)} at={0.5} />
                    <Ink tone="paper" width={2} d="M34,116 L64,84 L84,102 L98,90 L124,116" at={0.7} />
                    <Ink tone="paper" width={2} d={`${sketchLine(36, 138, 120, 138, 7)} ${sketchLine(36, 156, 102, 156, 8)}`} at={0.8} />
                    <Ink tone="red" d={sketchRect(38, 184, 82, 32, 9)} at={1} />
                    <Note x={79} y={206} at={1.2} size={16}>Sign up</Note>
                    <Note x={79} y={26} at={1.2} tone="teal" size={19}>app idea v2</Note>

                    {/* Flowchart */}
                    <Ink d="M292,40 C326,38 336,52 334,66 C332,84 306,90 284,88 C254,86 240,76 242,62 C244,46 266,38 298,42" at={1.1} />
                    <Note x={288} y={70} at={1.4}>Idea</Note>
                    <Ink d={sketchArrow(288, 94, 288, 130, 11)} at={1.4} />
                    <Ink d="M288,136 L346,178 L289,222 L230,179 Z" at={1.6} />
                    <Note x={288} y={185} at={1.9}>Good?</Note>
                    <Ink d={sketchArrow(352, 178, 420, 178, 13)} at={1.9} />
                    <Note x={384} y={166} at={2} tone="teal" size={16}>yes</Note>
                    <Ink d={sketchRect(430, 148, 118, 60, 15)} at={2.1} />
                    <Note x={489} y={185} at={2.4}>Build it</Note>
                    <Ink d="M226,178 C178,172 176,70 232,66 M219,58 L233,66 L221,75" at={2.1} />
                    <Note x={206} y={200} at={2.3} tone="teal" size={16}>no</Note>

                    {/* Doodle */}
                    <Ink tone="red" width={3} d="M470,22 L482,56 L518,56 L489,77 L501,112 L470,90 L441,112 L452,77 L423,56 L459,56 Z" at={2.5} />
                </svg>
                <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className={`qd-drawboard-canvas ${tool === "select" ? "" : "is-drawing"}`}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={endStroke}
                    onPointerCancel={endStroke}
                />
            </div>
            <div className="qd-drawboard-bar">
                <div className="qd-toolbar" role="toolbar" aria-label="Try the drawing tools">
                    {TOOLS.map(({ id, label, Icon }) => (
                        <button
                            key={id}
                            type="button"
                            aria-label={label}
                            title={label}
                            aria-pressed={tool === id}
                            onClick={() => setTool(id)}
                        >
                            <Icon size={18} />
                        </button>
                    ))}
                    <span className="qd-toolbar-rule" />
                    {INKS.map(({ name, value }) => (
                        <button
                            key={value}
                            type="button"
                            aria-label={`${name} ink`}
                            title={name}
                            aria-pressed={ink === value}
                            className="qd-swatch"
                            onClick={() => setInk(value)}
                        >
                            <span style={{ background: value }} />
                        </button>
                    ))}
                    <span className="qd-toolbar-rule" />
                    <button type="button" aria-label="Clear board" title="Clear board" onClick={clearBoard} disabled={!hasDrawn}>
                        <Trash2 size={18} />
                    </button>
                </div>
                <p>{hasDrawn ? "Now try it with your team." : "This one works. Draw on it."}</p>
            </div>
        </div>
    );
}
