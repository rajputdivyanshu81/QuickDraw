import { sketchArrow, sketchCylinder, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "./Ink";

/** The parts of QuickDraw and what they say to each other, drawn as on the board. */
export function SystemSketch({ label }: { label: string }) {
    return (
        <svg viewBox="0 0 820 410" role="img" aria-label={label}>
            {/* Two browsers */}
            <Ink d={sketchRect(16, 48, 156, 88, 1)} />
            <Ink d={sketchLine(16, 71, 172, 71, 2)} at={0.15} width={2} />
            <Note x={94} y={110} at={0.3}>Your browser</Note>
            <Ink d={sketchRect(16, 272, 156, 88, 3)} at={0.2} />
            <Ink d={sketchLine(16, 295, 172, 295, 4)} at={0.35} width={2} />
            <Note x={94} y={334} at={0.5}>Their browser</Note>

            {/* The two servers */}
            <Ink d={sketchRect(310, 42, 212, 96, 5)} at={0.6} tone="red" />
            <Note x={416} y={86} at={0.9} tone="red">WebSocket server</Note>
            <Note x={416} y={113} at={0.9} size={15}>drawing, chat, code</Note>
            <Ink d={sketchRect(310, 272, 212, 96, 6)} at={0.8} />
            <Note x={416} y={316} at={1.1} tone="teal">HTTP server</Note>
            <Note x={416} y={343} at={1.1} size={15}>rooms, notes, interviews</Note>

            {/* Drawings go both ways and live. Requests get an answer. */}
            <Ink d={sketchArrow(182, 82, 300, 82, 7)} at={1.3} tone="red" />
            <Ink d={sketchArrow(300, 100, 182, 100, 8)} at={1.4} tone="red" />
            <Ink d={sketchArrow(168, 262, 304, 150, 9)} at={1.6} tone="red" />
            <Ink d={sketchArrow(322, 158, 186, 270, 10)} at={1.7} tone="red" />
            <Ink d={sketchArrow(182, 326, 300, 326, 11)} at={1.9} tone="paper" />
            <Ink d={sketchArrow(130, 146, 300, 290, 12)} at={2} tone="paper" width={2} />

            {/* The database and what is outside */}
            <Ink d={sketchCylinder(660, 58, 130, 96)} at={2.2} />
            <Note x={725} y={120} at={2.5}>PostgreSQL</Note>
            <Ink d={sketchArrow(532, 92, 648, 104, 13)} at={2.6} tone="paper" />
            <Ink d={sketchArrow(500, 262, 652, 156, 14)} at={2.7} tone="paper" />
            <Ink d={sketchRect(634, 258, 172, 118, 15)} at={2.9} tone="paper" width={2} />
            <Note x={720} y={287} at={3.2} size={17}>Outside services</Note>
            <Note x={720} y={313} at={3.2} size={15}>video calls</Note>
            <Note x={720} y={335} at={3.2} size={15}>Java and C++</Note>
            <Note x={720} y={357} at={3.2} size={15}>AI</Note>
            <Ink d={sketchArrow(532, 322, 624, 320, 16)} at={3.1} tone="paper" />
        </svg>
    );
}
