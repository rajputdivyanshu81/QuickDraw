"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { TOOL_KEYS } from "@/lib/shortcuts";

function Keys({ title, rows }: { title: string; rows: [string, string][] }) {
    return (
        <section>
            <h3 className="mb-2.5 text-[15px] font-bold">{title}</h3>
            <dl className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5 text-[15px]">
                {rows.map(([label, key]) => (
                    <div key={label} className="contents">
                        <dt>{label}</dt>
                        <dd><kbd className="inline-block min-w-[26px] border border-line bg-raised px-1.5 py-0.5 text-center font-num text-[11px]">{key}</kbd></dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

export function ShortcutHelp({ interview, panels, onClose }: {
    interview: boolean;
    /** What each panel is called here, and its keys. */
    panels: [string, string][];
    onClose: () => void;
}) {
    // The native dialog traps focus and closes on Escape
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    return (
        <dialog
            ref={dialog}
            aria-labelledby="shortcut-title"
            onClose={onClose}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
            className="rm-float m-auto w-[min(680px,92vw)] p-0 backdrop:bg-black/50"
        >
            <div className="p-6">
                <header className="mb-4 flex items-center justify-between">
                    <h2 id="shortcut-title" className="rm-title !text-xl">Keyboard shortcuts</h2>
                    <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rm-icon -mr-2"><X /></button>
                </header>
                <div className="grid gap-6 sm:grid-cols-2">
                    <Keys title="Tools" rows={Object.values(TOOL_KEYS).map(({ label, key }) => [label, key])} />
                    <div className="space-y-6">
                        <Keys title="Board" rows={[
                            ["Show everything", "Shift+1"], ["Undo", "Ctrl+Z"], ["Redo", "Ctrl+Y"], ["Move the board", "Space + drag"], ["Icons", "I"],
                            ["Arrow that does not join", "Alt + drag"], ["Write in a shape or on an arrow", "Double-click"], ["New line in a shape", "Shift+Enter"],
                            [interview ? "Back to Select" : "Reset the view", "Esc"], ["This list", "?"],
                        ]} />
                        <Keys title="Panels" rows={panels} />
                    </div>
                </div>
            </div>
        </dialog>
    );
}
