"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PRACTICE_TRACKS, TrackId } from "@/config/practice-tracks";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { sketchArrow, sketchCylinder, sketchLine, sketchRect } from "@/lib/sketch";
import { Ink, Note } from "./Ink";

function HldDiagram() {
    return (
        <svg viewBox="0 0 560 400" role="img" aria-label="Architecture sketch of a URL shortener: client, API, cache and database">
            <Ink d={sketchRect(16, 160, 100, 60, 41)} />
            <Note x={66} y={196} at={0.2}>Client</Note>
            <Ink d={sketchArrow(124, 190, 196, 190, 42)} at={0.2} />
            <Ink d={sketchRect(206, 150, 130, 80, 43)} at={0.3} />
            <Note x={271} y={196} at={0.5}>Shortener</Note>
            <Ink d={sketchArrow(344, 172, 424, 104, 44)} at={0.5} />
            <Ink d={sketchRect(432, 60, 110, 60, 45)} at={0.6} />
            <Note x={487} y={96} at={0.8}>Cache</Note>
            <Ink d={sketchArrow(344, 212, 430, 276, 46)} at={0.7} />
            <Ink d={sketchCylinder(440, 266, 96, 74)} at={0.8} />
            <Note x={488} y={314} at={1}>URLs</Note>
            <Note x={206} y={104} at={1.1} tone="orange" size={21} anchor="start">385 reads/s</Note>
            <Note x={206} y={282} at={1.2} tone="orange" size={21} anchor="start">38 writes/s</Note>
            <Note x={360} y={384} at={1.3} tone="orange" size={21} anchor="start">3 TB in 5 years</Note>
        </svg>
    );
}

function ClassBox({ x, y, w, name, members, seed, at }: {
    x: number; y: number; w: number; name: string; members: string[]; seed: number; at: number;
}) {
    return (
        <>
            <Ink d={sketchRect(x, y, w, 36 + members.length * 22 + 8, seed)} at={at} />
            <Ink d={sketchLine(x, y + 34, x + w, y + 34, seed + 1)} at={at + 0.1} />
            <Note x={x + w / 2} y={y + 24} at={at + 0.2}>{name}</Note>
            {members.map((member, i) => (
                <Note key={member} x={x + 12} y={y + 57 + i * 22} at={at + 0.3} tone="violet" size={15} anchor="start">{member}</Note>
            ))}
        </>
    );
}

/** Not one of the practice problems, so it gives no answer away. */
function LldDiagram() {
    return (
        <svg viewBox="0 0 560 400" role="img" aria-label="Class diagram of a shopping cart: Cart has many Items, an Item uses a Discount, and Coupon and Sale extend Discount">
            <ClassBox x={16} y={40} w={150} name="Cart" members={["items: Item[]", "total()"]} seed={51} at={0} />
            <Ink d={`M168,84 l10,-7 l10,7 l-10,7 z ${sketchLine(188, 84, 218, 84, 53)}`} at={0.3} />
            <ClassBox x={220} y={40} w={132} name="Item" members={["price: Money", "cost()"]} seed={55} at={0.4} />
            <Ink d={sketchArrow(358, 84, 398, 84, 57)} at={0.7} />
            <ClassBox x={406} y={40} w={138} name="Discount" members={["ends: Date", "apply(price)"]} seed={59} at={0.8} />
            <Ink d="M475,134 l-10,16 h20 z M475,150 V200 M330,250 V200 H484 V250" at={1.1} />
            <Ink d={sketchRect(276, 252, 108, 50, 61)} at={1.3} />
            <Note x={330} y={284} at={1.5}>Sale</Note>
            <Ink d={sketchRect(430, 252, 108, 50, 63)} at={1.3} />
            <Note x={484} y={284} at={1.5}>Coupon</Note>
            <Ink tone="orange" d={sketchArrow(206, 312, 266, 282, 65)} at={1.7} />
            <Note x={16} y={322} at={1.8} tone="orange" size={21} anchor="start">Now add gift cards.</Note>
            <Note x={16} y={350} at={1.9} tone="orange" size={21} anchor="start">What changes?</Note>
        </svg>
    );
}

export default function PracticeTracks() {
    const [trackId, setTrackId] = useState<TrackId>("hld");
    const { createRoom, isCreating, error } = useCreateRoom();
    const track = PRACTICE_TRACKS.find((t) => t.id === trackId)!;
    const isSoon = track.status === "soon";

    return (
        <section id="practice" className="qd-section" aria-labelledby="practice-title">
            <div className="qd-practice-head">
                <h2 id="practice-title">Practise both rounds</h2>
                <div className="qd-switch" role="group" aria-label="Interview round">
                    {PRACTICE_TRACKS.map((t) => (
                        <button key={t.id} type="button" aria-pressed={t.id === trackId} onClick={() => setTrackId(t.id)}>
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="qd-practice">
                <div className="qd-practice-board" key={track.id}>
                    {track.id === "hld" ? <HldDiagram /> : <LldDiagram />}
                </div>

                <div className="qd-practice-copy">
                    <h3>{track.name}{isSoon && <span className="qd-badge">Coming soon</span>}</h3>
                    <p>{track.summary}</p>
                    <ul className="qd-capabilities">
                        {track.capabilities.map((c) => <li key={c}>{c}</li>)}
                    </ul>
                    <ul className="qd-problems">
                        {track.problems.map((p) => (
                            <li key={p.id}>
                                <button
                                    type="button"
                                    disabled={isSoon || isCreating}
                                    onClick={() => createRoom({ prefix: track.id, problemId: p.id })}
                                >
                                    <span>{p.title}</span>
                                    <small>{p.difficulty}</small>
                                    <ArrowRight size={18} aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                    {error && <p role="alert" className="qd-error">{error}</p>}
                </div>
            </div>

            <div className="qd-audience">
                <p><strong>Practising?</strong> Pick a problem and start drawing. Add your own AI key if you want an AI interviewer and feedback too. <Link href="/settings">Add a key</Link></p>
                <p><strong>Hiring?</strong> Set up a private interview and invite the candidate. Keep your own notes, reveal new requirements and fill in a scorecard. <Link href="/interviews">Set up an interview</Link></p>
            </div>
        </section>
    );
}
