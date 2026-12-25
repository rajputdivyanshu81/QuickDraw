"use client";

import { Download, Image as ImageIcon, Maximize, MousePointerBan, MousePointerClick, Palette, Presentation, Redo, Shapes, Sparkles, SunMoon, Undo } from "lucide-react";
import { Popover } from "./Popover";

const SHEETS = [
    { name: "White", value: "#ffffff" },
    { name: "Paper", value: "#fff1e6" },
    { name: "Light gray", value: "#f3f4f6" },
    { name: "Gray", value: "#9ca3af" },
    { name: "Dark gray", value: "#1f2937" },
    { name: "Black", value: "#000000" },
];

function pickImage(onPick: (file: File) => void) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => { if (input.files?.[0]) onPick(input.files[0]); };
    input.click();
}

/** Above the board: undo, the view, the sheet, and what goes in and out of it. */
export function BoardBar({ zoom, locked, compact, sheet, onSheet, onUndo, onRedo, onResetView, onFit, onImage, onExport, pointers, icons, assistant, slides }: {
    zoom: number;
    /** This person can only look. */
    locked: boolean;
    /** Not enough room for words. */
    compact: boolean;
    /** null when it follows the theme. */
    sheet: string | null;
    onSheet: (color: string | null) => void;
    onUndo: () => void;
    onRedo: () => void;
    onResetView: () => void;
    onFit: () => void;
    onImage: (file: File) => void;
    onExport: (format: "png" | "pdf") => void;
    /** Left out while nobody else is in the room. */
    pointers?: { hidden: boolean; onToggle: () => void };
    /** Buttons for the side panels. Left out where a panel is not offered. */
    icons?: { open: boolean; onToggle: () => void };
    assistant?: { open: boolean; onToggle: () => void };
    slides?: { open: boolean; onToggle: () => void };
}) {
    return (
        <div role="toolbar" aria-label="Board" className="rm-bar">
            {!locked && (
                <>
                    <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={onUndo} className="rm-icon"><Undo /></button>
                    <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={onRedo} className="rm-icon"><Redo /></button>
                    <span className="rm-sep" />
                </>
            )}
            <button type="button" title="Reset View" aria-label={`Zoom ${Math.round(zoom * 100)}%. Reset the view`} onClick={onResetView} className="rm-icon w-[58px] font-num !text-[12px] tabular-nums">
                {Math.round(zoom * 100)}%
            </button>
            <button type="button" title="Show Everything (Shift+1)" aria-label="Show everything" onClick={onFit} className="rm-icon"><Maximize /></button>
            <span className="rm-sep" />
            <Popover title="Board Color" className="rm-icon" panelClassName="rm-menu" button={<Palette />}>
                {(close) => [null, ...SHEETS].map((option) => (
                    <button key={option?.value ?? "theme"} type="button" aria-pressed={sheet === (option?.value ?? null)} onClick={() => { onSheet(option?.value ?? null); close(); }}
                        className="aria-pressed:bg-raised">
                        {option ? <span className="h-5 w-5 border border-line" style={{ background: option.value }} /> : <SunMoon className="h-5 w-5" />}
                        {option?.name ?? "Match the theme"}
                    </button>
                ))}
            </Popover>
            {!locked && <button type="button" title="Upload Image" aria-label="Upload an image" onClick={() => pickImage(onImage)} className="rm-icon"><ImageIcon /></button>}
            <Popover title="Export Canvas" className="rm-icon" panelClassName="rm-menu" button={<Download />}>
                {(close) => (["png", "pdf"] as const).map((format) => (
                    <button key={format} type="button" onClick={() => { onExport(format); close(); }}>Export as {format.toUpperCase()}</button>
                ))}
            </Popover>
            <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
                {icons && (
                    <button type="button" title="Search Icons (I)" aria-label="Icons" aria-pressed={icons.open} onClick={icons.onToggle} className="rm-btn"><Shapes />{!compact && "Icons"}</button>
                )}
                {assistant && (
                    <button type="button" title="AI Assistant" aria-label="AI Assistant" aria-pressed={assistant.open} onClick={assistant.onToggle} className="rm-btn"><Sparkles />{!compact && "Assistant"}</button>
                )}
                {slides && (
                    <button type="button" title="Toggle PPT Slides" aria-label="Slides" aria-pressed={slides.open} onClick={slides.onToggle} className="rm-btn"><Presentation />{!compact && "Slides"}</button>
                )}
                {pointers && (
                    <button type="button" title={pointers.hidden ? "Show Other People's Pointers" : "Hide Other People's Pointers"} aria-label="Hide other people's pointers" aria-pressed={pointers.hidden} onClick={pointers.onToggle} className="rm-icon">
                        {pointers.hidden ? <MousePointerBan /> : <MousePointerClick />}
                    </button>
                )}
            </div>
        </div>
    );
}
