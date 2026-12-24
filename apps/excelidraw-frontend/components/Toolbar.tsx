"use client";

import {
    ArrowRight, ArrowRightLeft, Circle, Eraser, Hand, Minus, MousePointer2, Pencil, Scissors, Square, TableProperties, Type, Workflow, Zap
} from "lucide-react";
import { INKS, inkOn } from "@/draw/ink";

export type Tool = "rect" | "circle" | "pencil" | "eraser" | "text" | "select" | "line" | "pan" | "ppt-capture" | "laser" | "arrow" | "lasso-copy" | "class" | "connector" | "sequence";

export const TOOLS = [
    { tool: "select", title: "Select (V)", Icon: MousePointer2 },
    { tool: "pan", title: "Move the Board (H, or hold Space)", Icon: Hand },
    { tool: "pencil", title: "Pencil (P)", Icon: Pencil },
    { tool: "eraser", title: "Eraser (E)", Icon: Eraser },
    { tool: "rect", title: "Rectangle (R)", Icon: Square },
    { tool: "circle", title: "Circle (C)", Icon: Circle },
    { tool: "arrow", title: "Arrow (A)", Icon: ArrowRight },
    { tool: "line", title: "Line (L)", Icon: Minus },
    { tool: "text", title: "Text (T)", Icon: Type },
    { tool: "class", title: "Class Box (U)", Icon: TableProperties },
    { tool: "connector", title: "Connect Classes (K)", Icon: Workflow },
    { tool: "sequence", title: "Sequence Diagram (S)", Icon: ArrowRightLeft },
    { tool: "lasso-copy", title: "Lasso Copy", Icon: Scissors },
    { tool: "laser", title: "Laser Pointer", Icon: Zap },
] as const;

/** What the next stroke will be, and its color. */
export function Toolbar({ selectedTool, onSelect, selectedColor, onColorSelect, sheet }: {
    selectedTool: Tool;
    onSelect: (tool: Tool) => void;
    selectedColor: string;
    onColorSelect: (color: string) => void;
    /** Color of the board, because ink looks different on a dark one. */
    sheet: string;
}) {
    return (
        <div role="toolbar" aria-label="Drawing tools" className="rm-tools">
            <div>
                {TOOLS.map(({ tool, title, Icon }) => (
                    <button key={tool} type="button" title={title} aria-label={title} aria-pressed={selectedTool === tool} onClick={() => onSelect(tool)} className="rm-icon"><Icon /></button>
                ))}
            </div>
            <div role="group" aria-label="Color">
                {INKS.map(({ name, value }) => (
                    <button key={value} type="button" title={name} aria-label={name} aria-pressed={selectedColor === value} onClick={() => onColorSelect(value)} className="rm-ink">
                        <span style={{ background: inkOn(sheet, value) }} />
                    </button>
                ))}
            </div>
        </div>
    );
}
