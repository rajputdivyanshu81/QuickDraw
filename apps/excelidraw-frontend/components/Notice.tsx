"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

const PLACE = "room-notices";

/** Where notices show, over the top of the board. One after another, so none covers another. */
export function NoticeArea({ className = "top-[112px] md:top-[60px]" }: { className?: string }) {
    return <div id={PLACE} className={`pointer-events-none absolute inset-x-0 z-[70] flex flex-col items-center gap-2 px-3 ${className}`} />;
}

/** A message for the person in the room. Give it buttons that make it go away. */
export function Notice({ role = "status", children }: { role?: "status" | "alert"; children: ReactNode }) {
    const notice = (
        <div role={role} className="rm-float pointer-events-auto flex max-w-[560px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-[15px]">
            {children}
        </div>
    );
    const place = document.getElementById(PLACE);
    return place ? createPortal(notice, place) : notice;
}
