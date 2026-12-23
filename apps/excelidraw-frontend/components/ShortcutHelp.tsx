"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { TOOL_KEYS, VIEWS } from "@/lib/shortcuts";

function Keys({ title, rows }: { title: string; rows: [string, string][] }) {
    return (
        <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">{title}</h3>
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm text-gray-700">
                {rows.map(([label, key]) => (
                    <div key={label} className="contents">
                        <dt>{label}</dt>
                        <dd><kbd className="rounded border border-gray-300 bg-gray-50 px-1.5 py-0.5 font-mono text-xs">{key}</kbd></dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

export function ShortcutHelp({ interview, onClose }: { interview: boolean; onClose: () => void }) {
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
            className="m-auto w-[min(680px,92vw)] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-black/50"
        >
            <div className="p-6">
                <header className="mb-4 flex items-center justify-between">
                    <h2 id="shortcut-title" className="text-lg font-bold text-gray-900">Keyboard shortcuts</h2>
                    <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
                        <X className="h-5 w-5" />
                    </button>
                </header>
                <div className="grid gap-6 sm:grid-cols-2">
                    <Keys title="Tools" rows={Object.values(TOOL_KEYS).map(({ label, key }) => [label, key])} />
                    <div className="space-y-6">
                        <Keys title="Board" rows={[
                            ["Show everything", "Shift+1"], ["Undo", "Ctrl+Z"], ["Redo", "Ctrl+Y"], ["Move the board", "Space + drag"],
                            [interview ? "Back to Select" : "Reset the view", "Esc"], ["This list", "?"],
                        ]} />
                        <Keys title="Panels" rows={VIEWS.filter((v) => interview || (v !== "Brief" && v !== "Code")).map((v) => [v, `Alt+${VIEWS.indexOf(v) + 1}`])} />
                    </div>
                </div>
            </div>
        </dialog>
    );
}
