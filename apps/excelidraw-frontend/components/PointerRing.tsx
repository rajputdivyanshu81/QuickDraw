"use client";
import { useEffect, useRef } from "react";

/** A ring around the mouse, so people watching a shared screen can follow it. It pulses on a click. */
export function PointerRing() {
    const ring = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const move = (e: PointerEvent) => {
            if (!ring.current || e.pointerType === "touch") return;
            ring.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
            ring.current.style.opacity = "1";
        };
        const press = (e: PointerEvent) => {
            move(e);
            ring.current?.firstElementChild?.animate(
                [{ transform: "scale(1)", backgroundColor: "rgb(249 115 22 / .45)" }, { transform: "scale(1.6)", backgroundColor: "rgb(249 115 22 / 0)" }],
                { duration: 350, easing: "ease-out" }
            );
        };
        const hide = () => { if (ring.current) ring.current.style.opacity = "0"; };
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerdown", press, true);
        document.documentElement.addEventListener("pointerleave", hide);
        return () => {
            window.removeEventListener("pointermove", move, true);
            window.removeEventListener("pointerdown", press, true);
            document.documentElement.removeEventListener("pointerleave", hide);
        };
    }, []);
    return (
        <div ref={ring} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[10000] opacity-0">
            <div className="-ml-4 -mt-4 h-8 w-8 rounded-full border-2 border-orange-500" />
        </div>
    );
}
