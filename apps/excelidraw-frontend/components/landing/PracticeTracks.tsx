"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PRACTICE_TRACKS, TrackId } from "@/config/practice-tracks";
import { useCreateRoom } from "@/hooks/useCreateRoom";

export default function PracticeTracks() {
    const [trackId, setTrackId] = useState<TrackId>("hld");
    const { createRoom, isCreating, error } = useCreateRoom();
    const track = PRACTICE_TRACKS.find((t) => t.id === trackId)!;
    const isSoon = track.status === "soon";

    return (
        <div className="qd-slab qd-sheet qd-practice">
            <div className="qd-switch" role="group" aria-label="Interview round">
                {PRACTICE_TRACKS.map((t) => (
                    <button key={t.id} type="button" aria-pressed={t.id === trackId} onClick={() => setTrackId(t.id)}>
                        <strong>{t.label}</strong> {t.name}
                    </button>
                ))}
            </div>
            <p>{track.summary}{isSoon && <span className="qd-badge">Coming soon</span>}</p>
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
            <p className="qd-practice-foot">Want an AI interviewer and feedback too? <Link href="/settings">Add your own AI key</Link></p>
        </div>
    );
}
