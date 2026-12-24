// The staircase and the typed code are adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { linkTo } from "@/lib/content";
import { sketchArrow, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "../Ink";

/** Links to pages, two in a row. */
export function PageRows({ pages }: { pages: string[] }) {
    return (
        <ul className="qd-problems">
            {pages.map(linkTo).map(({ href, title }) => (
                <li key={href}><Link href={href}><span>{title}</span><ArrowRight size={18} aria-hidden="true" /></Link></li>
            ))}
        </ul>
    );
}

const TOOLS = [
    { key: "R", name: "Rectangle", d: sketchRect(18, 26, 66, 46, 3) },
    { key: "C", name: "Circle", d: "M52,24 C78,22 88,36 86,50 C84,68 66,76 48,74 C26,72 16,60 18,46 C20,32 34,24 56,25" },
    { key: "A", name: "Arrow", d: sketchArrow(18, 70, 84, 28, 5, 14) },
    { key: "L", name: "Line", d: sketchLine(18, 30, 84, 68, 8) },
    { key: "P", name: "Pencil", d: "M16,58 C22,26 32,26 36,48 S48,74 54,46 S66,26 72,52 S82,66 88,42" },
    { key: "T", name: "Text", d: "M30,32 L30,26 L74,27 L74,33 M52,27 C51,42 53,58 52,74 M42,75 L63,74" },
];

/** Six tools, and the key that chooses each one. */
export function ToolSheet() {
    return (
        <div className="qd-slab qd-sheet">
            <div className="qd-drawboard-paper" data-ink="">
                <svg viewBox="0 0 640 176" role="img" aria-label={`Drawing tools and their keys: ${TOOLS.map(({ key, name }) => `${key} ${name}`).join(", ")}.`}>
                    {TOOLS.map(({ key, name, d }, i) => (
                        <g key={key} transform={`translate(${6 + i * 106} 0)`}>
                            <Ink d={d} at={i * 0.35} tone={i % 3 === 2 ? "red" : "teal"} width={3} />
                            <Ink d={sketchRect(36, 92, 32, 30, i + 11)} at={i * 0.35 + 0.3} tone="paper" width={2} />
                            <Note x={52} y={114} at={i * 0.35 + 0.5} size={19}>{key}</Note>
                            <Note x={52} y={150} at={i * 0.35 + 0.5} size={17}>{name}</Note>
                        </g>
                    ))}
                </svg>
            </div>
            <PageRows pages={["getting-started", "board", "board/shortcuts", "board/diagrams", "practice", "code", "calls", "chat-and-notes"]} />
        </div>
    );
}

const STEPS = [
    { when: "before", label: "Schedule", detail: "A title, a time, and the question now or later", page: "interviews#plan-an-interview", tone: "chalk" },
    { when: "before", label: "Invite", detail: "A link for each person, which works once", page: "interviews#invite-people", tone: "teal" },
    { when: "live", label: "Start", detail: "The candidate sees the problem when you press Start", page: "interviews/run", tone: "chalk" },
    { when: "after", label: "Score", detail: "Seven items, and private until you share them", page: "interviews/score", tone: "teal" },
    { when: "after", label: "Report", detail: "Print it or save it as PDF", page: "interviews/score#save-a-report", tone: "red" },
];

/** An interview as a flight of steps. Each one opens its guide. */
export function InterviewSteps() {
    return (
        <div data-ink="" className="qd-steps">
            <ol>
                {STEPS.map(({ when, label, detail, page, tone }, i) => (
                    <li key={label} data-tone={tone} style={{ "--i": i, "--from": `${0.1 + i * 0.18}s` } as CSSProperties}>
                        <small>{when}</small>
                        <p><strong><Link href={linkTo(page).href}>{label}</Link></strong>{detail}</p>
                    </li>
                ))}
            </ol>
            <div className="qd-ticks" />
        </div>
    );
}

const CHAR = 0.034;
const COMMANDS = ["git clone https://github.com/rajputdivyanshu81/QuickDraw.git", "cd QuickDraw", "pnpm install", "docker compose up -d db"];

/** The first commands. They type themselves once, in CSS, so the text is always in the page. */
export function Setup() {
    let clock = 0.2;
    return (
        <div className="qd-slab">
            <div data-ink="" data-grade="night" className="qd-pair">
                <pre>
                    {COMMANDS.map((text, i) => {
                        const from = clock;
                        clock += text.length * CHAR + 0.35;
                        const style = { "--n": text.length, "--from": `${from.toFixed(2)}s`, "--for": `${(text.length * CHAR).toFixed(2)}s` } as CSSProperties;
                        return <span key={text} className="qd-typed" style={style} data-last={i === COMMANDS.length - 1 || undefined}><span>{text}</span><i aria-hidden /></span>;
                    })}
                </pre>
            </div>
            <div className="qd-sheet">
                <PageRows pages={["local-setup", "architecture", "api/http", "api/ws", "environment", "deployment", "security", "contributing"]} />
            </div>
        </div>
    );
}
