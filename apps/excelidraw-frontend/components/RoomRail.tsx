"use client";

import { useState } from "react";
import { Check, Columns2, FileText, Keyboard, LayoutGrid, Link2, PenTool } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "./landing/Logo";
import { ThemeToggle } from "./ThemeToggle";

export type RoomView = "document" | "both" | "canvas";

/** The clipboard only works over HTTPS, so there is a second way. `near`: a window that is open keeps the focus. */
export async function copyLink(link: string, near: HTMLElement = document.body) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(link);
    const field = document.createElement("textarea");
    field.value = link;
    field.style.position = "fixed";
    field.style.left = "-9999px";
    near.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied) throw new Error("The browser did not copy the link");
}

/** Everything about the room rather than the drawing. `ai` and `talk` are the buttons that depend on the room. */
export function RoomRail({ view, onView, textLabel, ai, talk, onHelp, themed, boards, onShare }: {
    view: RoomView;
    onView: (view: RoomView) => void;
    /** What the panel beside the board is called. */
    textLabel: string;
    ai: React.ReactNode;
    talk: React.ReactNode;
    onHelp: () => void;
    /** Leave out the theme button where the room is always light. */
    themed: boolean;
    /** A way back to their own boards. Not in an interview. */
    boards: boolean;
    /** Opens the Share window. Without it, Share copies the address of the room. */
    onShare?: () => void;
}) {
    const [copied, setCopied] = useState<boolean | null>(null);
    const share = async () => {
        setCopied(await copyLink(window.location.href).then(() => true, () => false));
        setTimeout(() => setCopied(null), 2500);
    };
    const views = [
        { id: "document", label: textLabel, title: `${textLabel} only`, Icon: FileText },
        { id: "both", label: "Split", title: "Split View", Icon: Columns2 },
        { id: "canvas", label: "Board", title: "Board only", Icon: PenTool },
    ] as const;

    return (
        <nav aria-label="Room" className="rm-rail">
            <Link href="/" title="Home" aria-label="Home" className="rm-rail-item !text-paper"><span><LogoMark size={42} /></span></Link>
            <hr />
            {views.map(({ id, label, title, Icon }) => (
                <button key={id} type="button" title={title} aria-pressed={view === id} onClick={() => onView(id)} className="rm-rail-item"><Icon />{label}</button>
            ))}
            {ai}
            <div className="flex-1" />
            {boards && <Link href="/boards" title="My boards" className="rm-rail-item"><LayoutGrid />Boards</Link>}
            {talk}
            <button type="button" title={onShare ? "Share this board" : "Copy the link to this room"} aria-haspopup={onShare && "dialog"} onClick={onShare ?? share} className="rm-rail-item">
                {copied ? <Check /> : <Link2 />}<span role="status">{copied === null ? "Share" : copied ? "Copied" : "Failed"}</span>
            </button>
            <button type="button" title="Keyboard Shortcuts (?)" onClick={onHelp} className="rm-rail-item max-md:hidden"><Keyboard />Keys</button>
            {themed && <ThemeToggle className="rm-rail-item" label="Theme" />}
        </nav>
    );
}
