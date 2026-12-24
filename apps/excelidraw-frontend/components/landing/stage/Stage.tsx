// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { QUEUE_SIZE, SERVICES, TRAYS, type Sim } from "./sim";
import { SystemDrawing } from "./SystemDrawing";
import type { Grade } from "./StageScene";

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

const NAMES = ["Client", "Balancer", ...SERVICES, "Data", "Queue"];

/**
 * The scene behind the whole page. It stays put while the page scrolls and the camera flies through it.
 * Without WebGL, or before it loads, a line drawing of the same system stands in.
 */
export function Stage({
  sim,
  place,
  mode,
  setMode,
  grade,
  onGrade,
  onKnock,
  onBurst,
}: {
  sim: Sim;
  place: React.RefObject<number>;
  mode: StageMode;
  setMode: (mode: StageMode) => void;
  grade: Grade;
  onGrade: (grade: Grade) => void;
  onKnock: (service: number) => void;
  onBurst: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLElement | null)[]>([]);
  const readings = useRef<(HTMLElement | null)[]>([]);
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

  useEffect(() => {
    if (mode !== "live" || !visible) return;
    const id = setInterval(() => {
      for (let i = 0; i < 3; i++) {
        const el = readings.current[2 + i];
        if (!el) continue;
        let busy = 0;
        for (let t = 0; t < TRAYS; t++) if (sim.trays[i][t] > 0) busy++;
        el.textContent = sim.up[i] ? `${busy}/${TRAYS}` : `down ${Math.ceil(sim.backIn[i])}s`;
      }
      const queue = readings.current[6];
      if (queue) queue.textContent = `${sim.queued}/${QUEUE_SIZE}`;
    }, 120);
    return () => clearInterval(id);
  }, [mode, visible, sim]);

  const canvas = mode === "live" || mode === "still";
  return (
    <div ref={holder} aria-hidden data-grade={grade} className="qd-stage">
      <SystemDrawing
        className={`qd-stage-drawing ${drawn ? "is-hidden" : mode === "drawing" ? "is-final" : ""}`}
      />
      {canvas && (
        <Scene sim={sim} place={place} labels={labels} ground={holder} onGrade={onGrade} still={mode === "still"} active={visible} onKnock={onKnock} onBurst={onBurst} onDrawn={() => setDrawn(true)} />
      )}
      {mode === "live" &&
        NAMES.map((name, i) => (
          <div key={name} ref={(el) => void (labels.current[i] = el)} className="qd-stage-label" style={{ opacity: 0 }}>
            <span>
              {name}
              {i > 1 && i !== 5 && <b ref={(el) => void (readings.current[i] = el)} />}
            </span>
          </div>
        ))}
    </div>
  );
}
