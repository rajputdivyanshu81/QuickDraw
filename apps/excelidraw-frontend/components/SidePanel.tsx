"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";

/** Docked beside the board. Hidden rather than removed when closed, so nothing in it is lost. */
export function SidePanel({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
    return (
        // The board listens on window for Delete, Ctrl+Z and the tool keys
        <aside aria-label={title} hidden={!open} onKeyDown={(e) => e.stopPropagation()} className="rm-panel">
            <header className="rm-panel-head">
                <h2 className="rm-title">{title}</h2>
                <button type="button" aria-label={`Close ${title.toLowerCase()}`} title="Close" onClick={onClose} className="rm-icon"><X /></button>
            </header>
            {children}
        </aside>
    );
}
