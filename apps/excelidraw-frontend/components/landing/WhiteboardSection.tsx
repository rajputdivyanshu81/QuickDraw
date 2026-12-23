import { sketchArrow, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "./Ink";

/** Each tool is shown by the mark it leaves on the board. */
const TOOLS = [
    { name: "Pencil", mark: <Ink tone="orange" width={4} d="M14,62 C30,14 44,92 62,48 S86,16 98,58 S124,78 138,34" /> },
    { name: "Rectangle", mark: <Ink d={sketchRect(26, 20, 100, 58, 71)} /> },
    { name: "Circle", mark: <Ink d="M78,14 C108,14 116,34 114,52 C112,76 92,86 74,85 C50,84 40,66 41,48 C42,28 58,13 84,16" /> },
    { name: "Line and arrow", mark: <><Ink d={sketchLine(20, 32, 130, 24, 73)} /><Ink d={sketchArrow(20, 72, 130, 58, 75)} /></> },
    { name: "Text", mark: <><Note x={76} y={60} size={34}>Hello</Note><Ink tone="orange" d="M126,30 V68" /></> },
    {
        name: "Lasso copy",
        mark: (
            <>
                <Ink d={sketchRect(28, 34, 34, 26, 77)} />
                <path className="qd-dashed" d="M20,48 C18,20 66,18 74,40 C80,64 48,80 30,68 C24,64 21,56 20,48 Z" />
                <Ink tone="orange" d={sketchRect(96, 34, 34, 26, 79)} />
            </>
        ),
    },
    {
        name: "Image",
        mark: (
            <>
                <Ink d={sketchRect(28, 16, 96, 66, 81)} />
                <Ink tone="paper" width={2} d="M36,74 L60,46 L78,64 L92,50 L116,74" />
                <Ink tone="orange" d="M100,28 a7,7 0 1,1 -1,0" />
            </>
        ),
    },
    {
        name: "Laser pointer",
        mark: (
            <>
                <path className="qd-laser" d="M18,72 C44,74 60,30 92,36" />
                <circle className="qd-laser-dot" cx="96" cy="36" r="7" />
            </>
        ),
    },
    {
        name: "Eraser",
        mark: (
            <>
                <Ink tone="paper" d="M14,50 C24,34 34,64 46,48" />
                <Ink d="M66,62 L92,28 L118,46 L94,80 Z M78,46 L105,64" />
            </>
        ),
    },
    { name: "Undo and redo", mark: <><Ink d="M66,68 C66,34 40,30 22,42 M36,26 L20,43 L41,50" /><Ink tone="orange" d="M88,68 C88,34 114,30 132,42 M118,26 L134,43 L113,50" /></> },
];

export default function WhiteboardSection() {
    return (
        <section id="whiteboard" className="qd-section" aria-labelledby="whiteboard-title">
            <div className="qd-whiteboard-head">
                <h2 id="whiteboard-title">A whiteboard for whatever is in your head</h2>
                <p>Flowcharts, wireframes, lesson notes, a plan for the weekend. Open a room, share the link and draw on the same canvas at the same time.</p>
            </div>
            <ul className="qd-tools">
                {TOOLS.map(({ name, mark }) => (
                    <li key={name}>
                        <svg viewBox="0 0 152 96" aria-hidden="true">{mark}</svg>
                        {name}
                    </li>
                ))}
            </ul>
            <dl className="qd-facts">
                <div><dt>Live for everyone</dt><dd>Strokes, edits and deletes appear in the room as they happen.</dd></div>
                <div><dt>Room to spread out</dt><dd>Pan and zoom across an infinite canvas, on the background colour you like.</dd></div>
                <div><dt>Talk while you draw</dt><dd>Voice and chat are built into every room.</dd></div>
                <div><dt>Yours to keep</dt><dd>Export the board as PNG or PDF, or turn parts of it into PowerPoint slides.</dd></div>
            </dl>
        </section>
    );
}
