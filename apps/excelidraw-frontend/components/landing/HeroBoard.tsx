"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, MousePointer2, Pencil, Square, Trash2 } from "lucide-react";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { sketchArrow, sketchCylinder, sketchLine, sketchRect } from "@/lib/sketch";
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
    { name: "Orange", value: "#f97316" },
    { name: "Violet", value: "#a78bfa" },
    { name: "Green", value: "#22c55e" },
    { name: "Blue", value: "#3b82f6" },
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

/** Accepts a room id or a pasted room link. Returns null if it is neither. */
function parseRoomId(input: string) {
    const value = input.trim();
    const id = value.includes("/canvas/") ? value.split("/canvas/").pop()! : value;
    const clean = id.split(/[/?#]/)[0];
    return /^[\w-]+$/.test(clean) ? clean : null;
}

export default function HeroBoard() {
    const router = useRouter();
    const { createRoom, isCreating, error } = useCreateRoom();
    const [roomLink, setRoomLink] = useState("");
    const [linkError, setLinkError] = useState<string | null>(null);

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
        const observer = new ResizeObserver(() => {
            const dpr = window.devicePixelRatio || 1;
            canvas.width = canvas.clientWidth * dpr;
            canvas.height = canvas.clientHeight * dpr;
            requestDraw();
        });
        observer.observe(canvas);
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

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setLinkError(null);
        if (!roomLink.trim()) {
            createRoom();
            return;
        }
        const id = parseRoomId(roomLink);
        if (id) router.push(`/canvas/${id}`);
        else setLinkError("That doesn't look like a QuickDraw room link.");
    };

    const message = linkError || error;

    return (
        <section className="qd-hero" aria-labelledby="hero-title">
            <div className="qd-hero-inner">
                <div className="qd-hero-copy">
                    <h1 id="hero-title">Draw anything. <span>Defend everything.</span></h1>
                    <p>A shared whiteboard for sketches, diagrams and ideas, with everything a system design interview needs built in. Free to use.</p>

                    <form className="qd-join" onSubmit={handleSubmit}>
                        <input
                            type="text"
                            aria-label="Room link (leave empty to create a new room)"
                            aria-describedby={message ? "join-error" : undefined}
                            placeholder="Have a room link? Paste it"
                            value={roomLink}
                            onChange={(e) => setRoomLink(e.target.value)}
                        />
                        <button type="submit" className="qd-btn" disabled={isCreating}>
                            {roomLink.trim() ? "Join room" : isCreating ? "Creating…" : "Create a room"}
                        </button>
                    </form>
                    {message && <p id="join-error" role="alert" className="qd-error">{message}</p>}
                </div>

                <svg
                    className="qd-hero-diagram"
                    viewBox="0 0 600 540"
                    role="img"
                    aria-label="One board holding an app wireframe, a flowchart, a doodle, and a system diagram with an interviewer's question beside it"
                >
                    {/* Wireframe */}
                    <Ink d={sketchRect(20, 44, 118, 196, 3)} at={0.2} />
                    <Ink tone="paper" width={2} d={sketchRect(34, 60, 90, 56, 5)} at={0.5} />
                    <Ink tone="paper" width={2} d="M34,116 L64,84 L84,102 L98,90 L124,116" at={0.7} />
                    <Ink tone="paper" width={2} d={`${sketchLine(36, 138, 120, 138, 7)} ${sketchLine(36, 156, 102, 156, 8)}`} at={0.8} />
                    <Ink tone="orange" d={sketchRect(38, 184, 82, 32, 9)} at={1} />
                    <Note x={79} y={206} at={1.2} size={16}>Sign up</Note>
                    <Note x={79} y={26} at={1.2} tone="violet" size={19}>app idea v2</Note>

                    {/* Flowchart */}
                    <Ink d="M292,40 C326,38 336,52 334,66 C332,84 306,90 284,88 C254,86 240,76 242,62 C244,46 266,38 298,42" at={1.1} />
                    <Note x={288} y={70} at={1.4}>Idea</Note>
                    <Ink d={sketchArrow(288, 94, 288, 130, 11)} at={1.4} />
                    <Ink d="M288,136 L346,178 L289,222 L230,179 Z" at={1.6} />
                    <Note x={288} y={185} at={1.9}>Good?</Note>
                    <Ink d={sketchArrow(352, 178, 420, 178, 13)} at={1.9} />
                    <Note x={384} y={166} at={2} tone="violet" size={16}>yes</Note>
                    <Ink d={sketchRect(430, 148, 118, 60, 15)} at={2.1} />
                    <Note x={489} y={185} at={2.4}>Build it</Note>
                    <Ink d="M226,178 C178,172 176,70 232,66 M219,58 L233,66 L221,75" at={2.1} />
                    <Note x={206} y={200} at={2.3} tone="violet" size={16}>no</Note>

                    {/* Doodle */}
                    <Ink tone="orange" width={3} d="M470,22 L482,56 L518,56 L489,77 L501,112 L470,90 L441,112 L452,77 L423,56 L459,56 Z" at={2.5} />

                    {/* System design */}
                    <Ink d={sketchRect(20, 372, 104, 62, 17)} at={2.8} />
                    <Note x={72} y={409} at={3}>Client</Note>
                    <Ink d={sketchArrow(132, 403, 204, 403, 19)} at={3} />
                    <Ink d={sketchRect(222, 366, 92, 74, 21)} at={3.2} />
                    <Note x={268} y={409} at={3.4}>LB</Note>
                    <Ink d={sketchArrow(330, 403, 380, 403, 23)} at={3.4} />
                    <Ink d={sketchRect(390, 372, 84, 62, 25)} at={3.5} />
                    <Note x={432} y={409} at={3.7}>API</Note>
                    <Ink d={sketchArrow(480, 403, 508, 403, 27)} at={3.7} />
                    <Ink d={sketchCylinder(514, 376, 72, 56)} at={3.8} />
                    <Note x={550} y={416} at={4}>DB</Note>
                    <Ink tone="orange" width={3} d="M268,350 C318,348 332,376 328,406 C324,444 292,456 256,452 C220,448 206,424 210,396 C214,366 236,350 280,354" at={4.2} />
                    <Ink tone="orange" d={sketchArrow(206, 494, 232, 458, 31)} at={4.6} />
                    <Note x={20} y={524} at={4.7} tone="orange" size={24} anchor="start">What if this dies?</Note>
                </svg>
            </div>

            <canvas
                ref={canvasRef}
                aria-hidden="true"
                className={`qd-hero-canvas ${tool === "select" ? "" : "is-drawing"}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={endStroke}
                onPointerCancel={endStroke}
            />

            <div className="qd-toolbar-wrap">
                <p className="qd-toolbar-hint">{hasDrawn ? "Now try it with your team." : "This page is a board. Draw on it."}</p>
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
            </div>
        </section>
    );
}
