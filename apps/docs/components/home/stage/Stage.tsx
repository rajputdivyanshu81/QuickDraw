// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PARTS } from "./parts";
import type { Sim } from "./sim";
import type { Grade } from "./StageScene";
import { SystemDrawing } from "./SystemDrawing";

// Holds three.js. Only this page loads it, after the text.
const Scene = dynamic(() => import("./StageScene"), { ssr: false, loading: () => null });

export type StageMode = "pending" | "live" | "still" | "drawing";

function hasWebGL() {
    try {
        const gl = document.createElement("canvas").getContext("webgl2");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
        return !!gl;
    } catch {
        return false;
    }
}

/**
 * The scene behind the whole page. It stays put while the page scrolls and the camera flies through it.
 * Without WebGL, or before it loads, a line drawing of the same system stands in.
 * All of it is decoration for a screen reader: every page it opens is also a normal link on the page.
 */
export function Stage({ sim, place, mode, setMode, grade, onGrade }: {
    sim: Sim;
    place: React.RefObject<number>;
    mode: StageMode;
    setMode: (mode: StageMode) => void;
    grade: Grade;
    onGrade: (grade: Grade) => void;
}) {
    const router = useRouter();
    const holder = useRef<HTMLDivElement>(null);
    const labels = useRef<(HTMLElement | null)[]>([]);
    const [visible, setVisible] = useState(false);
    const [drawn, setDrawn] = useState(false);

    useEffect(() => {
        const media = window.matchMedia("(prefers-reduced-motion: reduce)");
        const decide = () => setMode(!hasWebGL() ? "drawing" : media.matches ? "still" : "live");
        // Let the text paint first.
        const id = setTimeout(decide, 60);
        media.addEventListener("change", decide);
        return () => {
            clearTimeout(id);
            media.removeEventListener("change", decide);
        };
    }, [setMode]);

    useEffect(() => {
        if (!holder.current) return;
        const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
        observer.observe(holder.current);
        return () => observer.disconnect();
    }, []);

    return (
        <div ref={holder} aria-hidden data-grade={grade} className="qd-stage">
            <SystemDrawing className={`qd-stage-drawing ${drawn ? "is-hidden" : mode === "drawing" ? "is-final" : ""}`} />
            {(mode === "live" || mode === "still") && (
                <Scene sim={sim} place={place} labels={labels} ground={holder} onGrade={onGrade} onOpen={(href) => router.push(href)} still={mode === "still"} active={visible} onDrawn={() => setDrawn(true)} />
            )}
            {mode === "live" && PARTS.map(({ name }, i) => (
                <div key={name} ref={(el) => void (labels.current[i] = el)} className="qd-stage-label" style={{ opacity: 0 }}><span>{name}</span></div>
            ))}
        </div>
    );
}
