import { sketchArrow, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "./Ink";

const STEPS = [
    {
        clock: "45:00",
        title: "Open the problem",
        text: "The brief lands in the room with requirements and scale numbers. Start the timer.",
        features: ["Problem briefs", "Countdown timer"],
        sketch: (
            <>
                <Ink d={sketchRect(30, 14, 116, 112, 2)} />
                <Ink tone="orange" d={sketchLine(44, 36, 104, 36, 4)} width={4} />
                <Ink tone="paper" d={sketchLine(44, 58, 130, 58, 5)} width={2} />
                <Ink tone="paper" d={sketchLine(44, 76, 122, 76, 6)} width={2} />
                <Ink tone="paper" d={sketchLine(44, 94, 128, 94, 7)} width={2} />
                <Ink tone="orange" d="M192,46 a24,24 0 1,1 -1,0 M192,70 V54 M192,70 L203,76" />
            </>
        ),
    },
    {
        clock: "40:00",
        title: "Draw it together",
        text: "Candidate and interviewer work on one canvas, and either of them can point at the weak spot.",
        features: ["Shared canvas", "Laser pointer"],
        sketch: (
            <>
                <Ink d={sketchRect(14, 24, 64, 40, 9)} />
                <Ink d={sketchArrow(84, 44, 136, 44, 11)} />
                <Ink d="M174,20 a25,25 0 1,1 -1,0" />
                <Ink d={sketchArrow(172, 74, 126, 104, 13)} />
                <Ink tone="orange" d="M18,106 C34,82 44,128 60,104 S88,96 104,112" width={4} />
            </>
        ),
    },
    {
        clock: "25:00",
        title: "Write it down",
        text: "Keep notes and API sketches beside the drawing. Drag the divider to give either side more room.",
        features: ["Split view", "Shared notes", "Code blocks"],
        sketch: (
            <>
                <Ink d={sketchRect(12, 16, 196, 108, 15)} />
                <Ink tone="orange" d={sketchLine(104, 16, 104, 124, 17)} width={4} />
                <Ink tone="paper" d={sketchLine(28, 42, 86, 42, 18)} width={2} />
                <Ink tone="paper" d={sketchLine(28, 62, 76, 62, 19)} width={2} />
                <Ink tone="paper" d={sketchLine(28, 82, 84, 82, 20)} width={2} />
                <Ink d={sketchRect(124, 36, 36, 26, 21)} />
                <Ink d={sketchArrow(150, 68, 172, 92, 22, 8)} />
            </>
        ),
    },
    {
        clock: "10:00",
        title: "Talk it through",
        text: "Speak with your interviewer in the room, or let the AI voice interviewer question your choices.",
        features: ["AI voice interviewer", "Room voice", "Room chat", "AI assistant"],
        sketch: (
            <>
                <Ink d="M16,18 H140 V74 H58 L40,92 V74 H16 Z" />
                <Note x={78} y={53} size={19}>Why Redis?</Note>
                {[158, 170, 182, 194, 206].map((x, i) => (
                    <Ink key={x} tone="orange" width={4} d={`M${x},${108 - [10, 24, 34, 18, 8][i]} V${108 + [10, 24, 16, 18, 8][i]}`} />
                ))}
            </>
        ),
    },
    {
        clock: "00:00",
        title: "Take it with you",
        text: "Save the board as an image or PDF, or capture parts of it as slides.",
        features: ["PNG", "PDF", "PowerPoint"],
        sketch: (
            <>
                <Ink d={sketchRect(22, 40, 104, 70, 25)} />
                <Ink d="M38,40 V24 H144 V92 H128" />
                <Ink tone="paper" width={2} d="M40,92 L62,68 L78,84 L94,62 L110,92" />
                <Ink tone="orange" width={4} d={sketchArrow(184, 30, 184, 104, 27, 15)} />
            </>
        ),
    },
];

export default function InterviewTimeline() {
    return (
        <section id="interviews" className="qd-section" aria-labelledby="interviews-title">
            <h2 id="interviews-title">Then run the whole interview on it</h2>
            <ol className="qd-timeline">
                {STEPS.map((step) => (
                    <li key={step.clock}>
                        <span className="qd-clock">{step.clock}</span>
                        <svg viewBox="0 0 220 140" aria-hidden="true">{step.sketch}</svg>
                        <div>
                            <h3>{step.title}</h3>
                            <p>{step.text}</p>
                            <ul>
                                {step.features.map((feature) => <li key={feature}>{feature}</li>)}
                            </ul>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}
