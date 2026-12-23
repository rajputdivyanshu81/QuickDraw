"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface PopoverProps {
    title: string;
    /** What the button shows. */
    button: ReactNode;
    className: string;
    /** Opens below the button, or beside it when the button is in the rail. */
    beside?: boolean;
    panelClassName?: string;
    children: (close: () => void) => ReactNode;
}

/** A button that opens a small panel. Escape, or a click anywhere else, closes it. */
export function Popover({ title, button, className, beside = false, panelClassName = "", children }: PopoverProps) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const panel = useRef<HTMLDivElement>(null);

    // Fixed to the window, because the bars it opens from scroll and would cut it off
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const at = root.current!.getBoundingClientRect(), box = panel.current!;
            const right = beside && window.innerWidth >= 768;
            const fit = (start: number, size: number, room: number) => `${Math.max(8, Math.min(start, room - size - 8))}px`;
            box.style.left = fit(right ? at.right + 6 : at.left, box.offsetWidth, window.innerWidth);
            box.style.top = fit(right ? at.top : at.bottom + 6, box.offsetHeight, window.innerHeight);
        };
        place();
        window.addEventListener("resize", place);
        return () => window.removeEventListener("resize", place);
    }, [open, beside]);

    useEffect(() => {
        if (!open) return;
        const press = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
        const key = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation(); // Escape also resets the board
            setOpen(false);
            root.current?.querySelector("button")?.focus();
        };
        window.addEventListener("pointerdown", press, true);
        window.addEventListener("keydown", key, true);
        return () => {
            window.removeEventListener("pointerdown", press, true);
            window.removeEventListener("keydown", key, true);
        };
    }, [open]);

    return (
        <div ref={root} className="shrink-0">
            <button type="button" title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>{button}</button>
            {open && <div ref={panel} className={`rm-float fixed z-[80] max-w-[calc(100vw-16px)] ${panelClassName}`}>{children(() => setOpen(false))}</div>}
        </div>
    );
}
