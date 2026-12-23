// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import { motion, useInView } from "framer-motion";
import { useRef, type CSSProperties } from "react";

type Line = [text: string, start: number];
const CHAR = 0.034;

// The candidate writes the classes while the interviewer adds a requirement. Not a practice problem, so it gives no answer away.
const CANDIDATE: Line[] = [];
let clock = 0.2;
for (const text of [
  "interface Discount {",
  "  apply(price: Money): Money;",
  "}",
  "",
  "class Item {",
  "  cost() {",
  "    return this.discount.apply(this.price);",
  "  }",
  "}",
]) {
  CANDIDATE.push([text, clock]);
  clock += text.length * CHAR + 0.06;
}
const INTERVIEWER: Line[] = [];
let other = clock + 0.3;
for (const text of ["Now add gift cards.", "Which classes change?"]) {
  INTERVIEWER.push([text, other]);
  other += text.length * CHAR * 1.6 + 0.3;
}

function Typed({ line: [text, start], by, last, slow = 1 }: { line: Line; by: "Candidate" | "Interviewer"; last: boolean; slow?: number }) {
  const style = {
    "--n": Math.max(1, text.length),
    "--from": `${start.toFixed(2)}s`,
    "--for": `${(text.length * CHAR * slow).toFixed(2)}s`,
  } as CSSProperties;
  return (
    <span className="qd-typed" style={style} data-by={by} data-last={last || undefined}>
      <span>{text}</span>
      <i aria-hidden>
        <b>{by}</b>
      </i>
    </span>
  );
}

/** Classes as code, then a new requirement. Plays once in CSS, so the text is always in the page. */
export function PairCode() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  return (
    <div ref={ref} data-play={inView || undefined} data-grade="night" className="qd-pair qd-slab">
      <pre>
        {CANDIDATE.map((line, i) => (
          <Typed key={i} line={line} by="Candidate" last={i === CANDIDATE.length - 1} />
        ))}
      </pre>
      <div className="qd-pair-requirement">
        <p>New requirement</p>
        {INTERVIEWER.map((line, i) => (
          <Typed key={i} line={line} by="Interviewer" last={i === INTERVIEWER.length - 1} slow={1.6} />
        ))}
      </div>
    </div>
  );
}

const once = { once: true, amount: 0.35 } as const;
const draw = (delay: number, duration = 0.55) => ({
  initial: { pathLength: 0, opacity: 0 },
  whileInView: { pathLength: 1, opacity: 1 },
  viewport: once,
  transition: { pathLength: { duration, delay, ease: "easeInOut" as const }, opacity: { duration: 0.01, delay } },
});
const land = (delay: number) => ({
  initial: { opacity: 0, y: -26 },
  whileInView: { opacity: 1, y: 0 },
  viewport: once,
  transition: { duration: 0.32, delay, ease: [0.2, 0.7, 0.1, 1] as const },
});

const KNOCKED = 3.9;
const BEFORE = ["M128 200H372V104H560", "M128 200H372V296H560"];
const AFTER = "M128 200H372V104H560";

/** A named laser pointer, as in a room. */
function Pointer({ name, x, y, times, duration, className }: { name: string; x: number[]; y: number[]; times: number[]; duration: number; className: string }) {
  return (
    <motion.g
      initial={{ x: x[0], y: y[0], opacity: 0 }}
      whileInView={{ x, y, opacity: 1 }}
      viewport={once}
      transition={{ duration, times, ease: "easeInOut", opacity: { duration: 0.2 } }}
      className="motion-reduce:hidden"
    >
      <circle r="7" className={className} stroke="#0A2227" strokeWidth="1.5" />
      <rect x="9" y="9" width={name.length * 8.5 + 13} height="21" className={className} />
      <text x="15" y="24" className="fill-[#0A2227] text-[14px] font-bold">{name}</text>
    </motion.g>
  );
}

/** The candidate places the parts and joins them up. The interviewer crosses one out, and the requests take the other way. */
export function BoardSketch() {
  return (
    <svg
      viewBox="0 0 680 400"
      className="qd-slab w-full bg-[#F1F4EA]"
      role="img"
      aria-label="A shared board. The candidate draws a client, a load balancer, two services, a database and a queue. The interviewer crosses out a service, and requests go through the one that is left."
      fill="none"
    >
      <defs>
        <pattern id="qd-dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="10" cy="10" r="1.2" fill="#0E2A2F" opacity=".22" />
        </pattern>
      </defs>
      <rect width="680" height="400" fill="url(#qd-dots)" />

      <g stroke="#0E2A2F" strokeWidth="3">
        <motion.path d="M128 200h54" {...draw(1.1, 0.3)} />
        <motion.path d="M318 200h54v-96h28" {...draw(1.7)} />
        <motion.path d="M372 200v96h28" {...draw(1.9)} />
        <motion.path d="M520 104h40" {...draw(2.6, 0.3)} />
        <motion.path d="M520 296h40" {...draw(2.8, 0.3)} />
      </g>

      <motion.g initial={{ opacity: 0 }} whileInView={{ opacity: [0, 1, 1, 0] }} viewport={once} transition={{ delay: 2.9, duration: KNOCKED - 2.7, times: [0, 0.1, 0.9, 1] }} className="motion-reduce:hidden">
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x="-7" y="-7" width="14" height="14" fill="#F0492E" className="qd-flow" style={{ offsetPath: `path("${BEFORE[i % 2]}")`, animationDelay: `${i * -0.7}s` }} />
        ))}
      </motion.g>
      <motion.g initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={once} transition={{ delay: KNOCKED + 0.5 }} className="motion-reduce:hidden">
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x="-7" y="-7" width="14" height="14" fill="#F0492E" className="qd-flow" style={{ offsetPath: `path("${AFTER}")`, animationDelay: `${i * -0.7}s` }} />
        ))}
      </motion.g>

      <g stroke="#0E2A2F" strokeWidth="3" className="text-[19px] font-bold" textAnchor="middle">
        <motion.g {...land(0.3)}>
          <path d="M24 164h104v72H24z" fill="#F1F4EA" />
          <text x="76" y="207" fill="#0E2A2F" stroke="none">Client</text>
        </motion.g>
        <motion.g {...land(0.75)}>
          <path d="M250 132l68 68-68 68-68-68z" fill="#F0492E" />
          <text x="250" y="206" fill="#08191C" stroke="none">Balancer</text>
        </motion.g>
        <motion.g {...land(1.3)}>
          <path d="M400 68h120v72H400z" fill="#0B6469" />
          <text x="460" y="111" fill="#F1F4EA" stroke="none">Feed</text>
        </motion.g>
        <motion.g {...land(1.55)}>
          <path d="M400 260h120v72H400z" fill="#0B6469" />
          <text x="460" y="303" fill="#F1F4EA" stroke="none">Search</text>
        </motion.g>
        <motion.g {...land(2.1)}>
          <path d="M560 76c0-20 96-20 96 0v56c0 20-96 20-96 0z" fill="#F2B134" />
          <path d="M560 76c0 20 96 20 96 0" />
          <text x="608" y="122" fill="#0E2A2F" stroke="none">Data</text>
        </motion.g>
        <motion.g {...land(2.35)}>
          <path d="M560 268h96v56h-96z" fill="#F2B134" />
          <path d="M584 268v56M608 268v56M632 268v56" />
          <text x="608" y="350" fill="#0E2A2F" stroke="none">Queue</text>
        </motion.g>
      </g>

      <g stroke="#C4290F" strokeWidth="7">
        <motion.path d="M392 250c44 26 92 60 138 92" {...draw(KNOCKED - 0.35, 0.25)} />
        <motion.path d="M530 252c-46 24-96 62-136 90" {...draw(KNOCKED, 0.25)} />
      </g>
      <motion.g {...land(KNOCKED + 0.4)}>
        <path d="M168 318h196v52H168z" fill="#F2B134" stroke="#0E2A2F" strokeWidth="3" />
        <text x="266" y="351" textAnchor="middle" fill="#0E2A2F" className="text-[19px] font-bold">What if this dies?</text>
      </motion.g>

      <Pointer name="Candidate" className="fill-[#F2B134]" duration={3.2} times={[0, 0.1, 0.24, 0.42, 0.5, 0.68, 0.76, 1]} x={[60, 90, 264, 474, 474, 622, 622, 560]} y={[380, 216, 214, 116, 306, 116, 300, 196]} />
      <Pointer name="Interviewer" className="fill-[#FF7A5E]" duration={KNOCKED + 0.9} times={[0, 0.68, 0.74, 0.81, 0.82, 0.88, 1]} x={[300, 330, 392, 530, 530, 394, 350]} y={[30, 60, 250, 342, 252, 342, 352]} />
    </svg>
  );
}

const STEPS = [
  { at: "45:00", label: "Open the problem", detail: "A brief with requirements and scale numbers", tone: "chalk" },
  { at: "40:00", label: "Draw it together", detail: "One board, and a laser pointer for the weak spot", tone: "amber" },
  { at: "25:00", label: "Write it down", detail: "Shared notes and code beside the drawing", tone: "chalk" },
  { at: "10:00", label: "Talk it through", detail: "Room voice and chat, your own call, or an AI interviewer", tone: "teal" },
  { at: "00:00", label: "Take it with you", detail: "PNG, PDF or PowerPoint slides", tone: "red" },
];

/** The round as a flight of steps. */
export function RoundSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  return (
    <div ref={ref} data-play={inView || undefined} className="qd-steps">
      <ol>
        {STEPS.map((step, i) => (
          <li key={step.at} data-tone={step.tone} style={{ "--i": i, "--from": `${0.1 + i * 0.18}s` } as CSSProperties}>
            <time>{step.at}</time>
            <p>
              <strong>{step.label}</strong>
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
      <div className="qd-ticks" />
    </div>
  );
}
