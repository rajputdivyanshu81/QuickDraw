"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ROUNDS, type TrackId } from "@/config/rounds";
import { useCreateRoom } from "@/hooks/useCreateRoom";

// Holds every problem, so it only loads when someone opens it.
const PracticeModal = dynamic(() => import("./PracticeModal"), { ssr: false });

export default function PracticeTracks() {
    const [trackId, setTrackId] = useState<TrackId>("hld");
    const [showAll, setShowAll] = useState(false);
    const { createRoom, isCreating, error } = useCreateRoom();
    const track = ROUNDS.find((t) => t.id === trackId)!;
    const isSoon = track.status === "soon";

    return (
        <div className="qd-slab qd-sheet qd-practice">
            <div className="qd-switch" role="group" aria-label="Interview round">
                {ROUNDS.map((t) => (
                    <button key={t.id} type="button" aria-pressed={t.id === trackId} onClick={() => setTrackId(t.id)}>
                        <strong>{t.label}</strong> {t.name}
                    </button>
                ))}
            </div>
            <p>{track.summary}{isSoon && <span className="qd-badge">Coming soon</span>}</p>
            <ul className="qd-problems">
                {track.featured.map((p) => (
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
            <p><button type="button" className="qd-btn qd-btn-quiet" onClick={() => setShowAll(true)}>See all {track.total} {track.label} problems</button></p>
            {error && <p role="alert" className="qd-error">{error}</p>}
            <p className="qd-practice-foot">Want an AI interviewer and feedback too? <Link href="/settings">Add your own AI key</Link></p>
            {showAll && <PracticeModal round={trackId} onClose={() => setShowAll(false)} />}
        </div>
    );
}
