"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useTheme } from "next-themes";
import { Maximize, Redo, Undo } from "lucide-react";
import { initDraw } from "@/draw";
import { DARK_SHEET, INKS, LIGHT_SHEET, inkOn } from "@/draw/ink";
import { isTyping, shortcutFor } from "@/lib/shortcuts";
import { TOOLS, type Tool } from "../Toolbar";

/** Enough for a tree, a graph or an array. */
const SKETCH: readonly Tool[] = ["select", "pan", "pencil", "eraser", "circle", "rect", "arrow", "line", "text"];
const BUTTONS = TOOLS.filter(({ tool }) => SKETCH.includes(tool));

/** A small board for one person to sketch on. It is saved like any other board. */
export default function Scratchpad({ roomId, socket, token }: { roomId: string; socket: WebSocket; token: string }) {
    const box = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const board = useRef<Awaited<ReturnType<typeof initDraw>> | null>(null);
    const [size, setSize] = useState({ width: 0, height: 0, ratio: 1 });
    const [tool, setTool] = useState<Tool>("pencil");
    const [ink, setInk] = useState("black");
    const { resolvedTheme } = useTheme();
    const sheet = resolvedTheme === "light" ? LIGHT_SHEET : DARK_SHEET;
    const { getToken } = useAuth();
    const latest = useRef({ tool, ink, sheet, getToken });
    latest.current = { tool, ink, sheet, getToken };

    useEffect(() => {
        const measure = () => {
            const { clientWidth, clientHeight } = box.current!;
            // Hidden, on a phone. Keep the last size until it comes back.
            if (!clientWidth || !clientHeight) return;
            // One canvas pixel for each screen pixel, or it looks blurry
            const ratio = Math.min(window.devicePixelRatio || 1, 3);
            const fit = (length: number) => Math.round(length * ratio) / ratio;
            setSize({ width: fit(clientWidth), height: fit(clientHeight), ratio });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(box.current!);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, []);
    // A new size clears the canvas
    useLayoutEffect(() => { board.current?.redraw(); }, [size]);

    const measured = size.width > 0;
    useEffect(() => {
        if (!measured) return;
        let closed = false;
        void initDraw(canvas.current!, roomId, socket, latest.current.tool, token, undefined, latest.current.sheet, undefined, undefined, {
            getToken: () => latest.current.getToken(),
        }).then((ready) => {
            if (closed || !ready) return ready?.cleanup();
            board.current = ready;
            ready.updateTool(latest.current.tool);
            ready.updateColor(latest.current.ink);
            ready.updateBackgroundColor(latest.current.sheet, "#ffffff");
        });
        return () => {
            closed = true;
            board.current?.cleanup();
            board.current = null;
            // Nothing else on the page reads the messages this way
            socket.onmessage = null;
        };
    }, [measured, roomId, socket, token]);

    useEffect(() => { board.current?.updateTool(tool); }, [tool]);
    useEffect(() => { board.current?.updateColor(ink); }, [ink]);
    useEffect(() => { board.current?.updateBackgroundColor(sheet, "#ffffff"); }, [sheet]);

    useEffect(() => {
        const press = (e: KeyboardEvent) => {
            const shortcut = shortcutFor(e, isTyping(document.activeElement));
            if (!shortcut || "view" in shortcut) return;
            if ("tool" in shortcut) {
                if (!SKETCH.includes(shortcut.tool)) return;
                setTool(shortcut.tool);
            } else if (shortcut.action === "undo") board.current?.undo();
            else if (shortcut.action === "redo") board.current?.redo();
            else if (shortcut.action === "fit") board.current?.fitToBoard();
            else return;
            e.preventDefault();
        };
        window.addEventListener("keydown", press);
        return () => window.removeEventListener("keydown", press);
    }, []);

    return (
        <section aria-label="Scratchpad" className="flex h-full min-h-0 flex-col">
            <div role="toolbar" aria-label="Drawing tools" className="flex shrink-0 flex-wrap items-center border-b border-line px-1.5 py-1">
                {BUTTONS.map(({ tool: name, title, Icon }) => (
                    <button key={name} type="button" title={title} aria-label={title} aria-pressed={tool === name} onClick={() => setTool(name)} className="rm-icon"><Icon /></button>
                ))}
                <div role="group" aria-label="Color" className="flex">
                    {INKS.map(({ name, value }) => (
                        <button key={value} type="button" title={name} aria-label={name} aria-pressed={ink === value} onClick={() => setInk(value)} className="rm-ink w-[34px]">
                            <span style={{ background: inkOn(sheet, value) }} />
                        </button>
                    ))}
                </div>
                <div className="ml-auto flex">
                    <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => board.current?.undo()} className="rm-icon"><Undo /></button>
                    <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={() => board.current?.redo()} className="rm-icon"><Redo /></button>
                    <button type="button" title="Show Everything (Shift+1)" aria-label="Show everything" onClick={() => board.current?.fitToBoard()} className="rm-icon"><Maximize /></button>
                </div>
            </div>
            <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
                <canvas
                    ref={canvas}
                    width={Math.round(size.width * size.ratio)}
                    height={Math.round(size.height * size.ratio)}
                    style={{ width: size.width, height: size.height }}
                    className="absolute left-0 top-0"
                />
            </div>
        </section>
    );
}
