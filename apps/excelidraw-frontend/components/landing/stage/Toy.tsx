// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import { useEffect, useRef, useState } from "react";
import { QUEUE_SIZE, SERVICES, type Sim } from "./sim";

const READINGS = ["in", "out", "queue", "rerouted", "refused"] as const;

/** The controls for the system behind the headline. Figures are written straight to the page, not through React. */
export function Toy({ sim, onKnock, onBurst }: { sim: Sim; onKnock: (service: number) => void; onBurst: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const cells = useRef<(HTMLElement | null)[]>([]);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [status, setStatus] = useState("Every service is keeping up.");

  useEffect(() => {
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => (visible = !!entry?.isIntersecting));
    if (root.current) observer.observe(root.current);
    const id = setInterval(() => {
      if (!visible) return;
      const values = [
        `${sim.arriving.toFixed(1)}/s`,
        `${sim.finishing.toFixed(1)}/s`,
        `${sim.queued}/${QUEUE_SIZE}`,
        `${sim.rerouted}`,
        `${sim.refused}`,
      ];
      values.forEach((value, i) => {
        const cell = cells.current[i];
        if (cell && cell.textContent !== value) cell.textContent = value;
      });
      buttons.current.forEach((button, i) => button?.setAttribute("aria-disabled", String(!sim.up[i])));
      // Only renders when the sentence changes.
      setStatus(sim.status());
    }, 200);
    return () => {
      clearInterval(id);
      observer.disconnect();
    };
  }, [sim]);

  return (
    <div ref={root} className="qd-toy">
      <div className="qd-toy-head">
        <p>What if this dies?</p>
        <p role="status">{status}</p>
      </div>
      <div className="qd-toy-buttons">
        {SERVICES.map((name, i) => (
          <button
            key={name}
            ref={(el) => void (buttons.current[i] = el)}
            type="button"
            onClick={() => onKnock(i)}
            aria-label={`Knock out ${name}`}
          >
            <span>Drop </span>
            {name}
          </button>
        ))}
        <button type="button" className="qd-toy-burst" onClick={onBurst}>
          Send a burst
        </button>
      </div>
      <dl>
        {READINGS.map((name, i) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd ref={(el) => void (cells.current[i] = el)}>{i < 2 ? "0.0/s" : i === 2 ? `0/${QUEUE_SIZE}` : "0"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
