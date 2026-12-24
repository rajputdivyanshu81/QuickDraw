"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { ICON_DRAG, ICON_GROUPS, findIcons, loadIcons, type BoardIcon } from "@/lib/board-icons";
import { SidePanel } from "./SidePanel";

function Tiles({ icons, onPick }: { icons: BoardIcon[]; onPick: (icon: BoardIcon) => void }) {
    return (
        <ul className="grid grid-cols-4 gap-1">
            {icons.map((icon) => (
                <li key={`${icon.group} ${icon.name}`}>
                    <button
                        type="button"
                        title={icon.name}
                        draggable
                        onDragStart={(e) => {
                            const { name, path, line } = icon;
                            e.dataTransfer.setData(ICON_DRAG, JSON.stringify({ name, path, line }));
                            e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => onPick(icon)}
                        className="flex h-full w-full flex-col items-center gap-1.5 px-0.5 py-2.5 hover:bg-raised"
                    >
                        <svg viewBox="0 0 24 24" aria-hidden className="h-7 w-7 shrink-0"
                            {...(icon.line ? { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } : { fill: "currentColor" })}>
                            <path d={icon.path} />
                        </svg>
                        <span className="line-clamp-2 max-w-full text-center text-[11.5px] leading-tight [overflow-wrap:anywhere]">{icon.name}</span>
                    </button>
                </li>
            ))}
        </ul>
    );
}

/** Icons for a system design. A click puts one in the middle of the board, and a drag puts it anywhere. */
export function IconPanel({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (icon: BoardIcon) => void }) {
    const [icons, setIcons] = useState<BoardIcon[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [text, setText] = useState("");
    const [group, setGroup] = useState("");
    const field = useRef<HTMLInputElement>(null);
    const list = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (open) field.current?.focus();
    }, [open]);

    useEffect(() => {
        if (!open || icons || failed) return;
        let gone = false;
        loadIcons().then((all) => { if (!gone) setIcons(all); }, () => { if (!gone) setFailed(true); });
        return () => { gone = true; };
    }, [open, icons, failed]);

    const found = useMemo(() => findIcons(icons ?? [], text, group), [icons, text, group]);
    useEffect(() => { if (list.current) list.current.scrollTop = 0; }, [text, group]);

    const sections = text.trim() || group ? null : ICON_GROUPS.map(({ id, name }) => ({ id, name, icons: found.filter((icon) => icon.group === id) }));

    return (
        <SidePanel title="Icons" open={open} onClose={onClose}>
            <div className="shrink-0 border-b border-line p-3">
                <label className="relative block">
                    <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                        ref={field}
                        type="search"
                        aria-label="Search icons"
                        placeholder="Search: client, server, aws, kubernetes"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && text.trim() && found[0]) onPick(found[0]); }}
                        className="rm-field w-full !pl-8"
                    />
                </label>
                <div role="group" aria-label="Category" className="mt-2.5 flex flex-wrap gap-1">
                    {[{ id: "", name: "All" }, ...ICON_GROUPS].map(({ id, name }) => (
                        <button key={id} type="button" aria-pressed={group === id} onClick={() => setGroup(id)}
                            className="border border-line px-2 py-1 text-[12.5px] font-semibold hover:bg-raised aria-pressed:bg-paper aria-pressed:text-board">
                            {name}
                        </button>
                    ))}
                </div>
            </div>
            <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-2">
                {failed ? (
                    <p className="p-2 text-[15px] text-muted">The icons could not be loaded. <button type="button" onClick={() => setFailed(false)} className="rm-link text-paper">Try again</button></p>
                ) : !icons ? (
                    <p className="p-2 text-[15px] text-muted">Loading icons...</p>
                ) : sections ? sections.map(({ id, name, icons: some }) => (
                    <section key={id} aria-label={name} className="mb-4">
                        <h3 className="px-2 pb-1 pt-1.5 text-[13px] font-bold text-muted">{name}</h3>
                        <Tiles icons={some} onPick={onPick} />
                    </section>
                )) : found.length ? <Tiles icons={found} onPick={onPick} /> : (
                    <div className="p-2 text-[15px] text-muted">
                        <p>No icon found for “{text.trim()}”.</p>
                        {group ? <button type="button" onClick={() => setGroup("")} className="rm-link mt-1 text-paper">Search in all categories</button>
                            : <p className="mt-1">Try a simpler word, such as queue or cache. You can rename an icon on the board with a double click.</p>}
                    </div>
                )}
            </div>
        </SidePanel>
    );
}
