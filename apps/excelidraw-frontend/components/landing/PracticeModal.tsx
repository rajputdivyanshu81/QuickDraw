"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { PRACTICE_TRACKS, Difficulty, TrackId } from "@/config/practice-tracks";
import { useCreateRoom } from "@/hooks/useCreateRoom";

export default function PracticeModal({ round = "all", onClose }: { round?: TrackId | "all"; onClose: () => void }) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [trackId, setTrackId] = useState<TrackId | "all">(round);
    const [difficulty, setDifficulty] = useState<Difficulty | "all">("all");
    const [query, setQuery] = useState("");
    const { createRoom, isCreating, error } = useCreateRoom();

    // The native dialog gives us the focus trap, Escape to close and focus restore.
    useEffect(() => {
        const dialog = dialogRef.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, []);

    const q = query.trim().toLowerCase();
    const results = PRACTICE_TRACKS
        .filter((track) => trackId === "all" || track.id === trackId)
        .flatMap((track) => track.problems.map((problem) => ({ track, problem })))
        .filter(({ problem }) =>
            (difficulty === "all" || problem.difficulty === difficulty) &&
            (problem.title.toLowerCase().includes(q) || problem.description.toLowerCase().includes(q))
        );

    return (
        <dialog
            ref={dialogRef}
            className="qd-modal"
            data-grade="theme"
            aria-labelledby="modal-title"
            onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div className="qd-modal-body">
                <header>
                    <h2 id="modal-title">Pick a problem</h2>
                    <button type="button" className="qd-icon-btn" aria-label="Close" onClick={onClose}><X size={20} /></button>
                </header>

                <div className="qd-modal-filters">
                    <label>
                        <Search size={16} aria-hidden="true" />
                        <input
                            type="search"
                            aria-label="Search problems"
                            placeholder="Search problems"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </label>
                    <select aria-label="Round" value={trackId} onChange={(e) => setTrackId(e.target.value as TrackId | "all")}>
                        <option value="all">HLD and LLD</option>
                        {PRACTICE_TRACKS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | "all")}>
                        <option value="all">Any difficulty</option>
                        <option>Easy</option>
                        <option>Medium</option>
                        <option>Hard</option>
                    </select>
                </div>

                <p className="qd-modal-count" role="status">{results.length} {results.length === 1 ? "problem" : "problems"}</p>
                {error && <p role="alert" className="qd-error">{error}</p>}

                <ul className="qd-modal-list">
                    {results.map(({ track, problem }) => (
                        <li key={problem.id}>
                            <div>
                                <h3>{problem.title}</h3>
                                <p>{problem.description}</p>
                                <small>{track.label}, {problem.difficulty}</small>
                            </div>
                            <button
                                type="button"
                                className="qd-btn qd-btn-quiet"
                                disabled={isCreating || track.status === "soon"}
                                onClick={() => createRoom({ prefix: track.id, problemId: problem.id })}
                            >
                                {track.status === "soon" ? "Coming soon" : "Start"}
                            </button>
                        </li>
                    ))}
                    {results.length === 0 && <li className="qd-modal-empty">No problems match. Try a different search or filter.</li>}
                </ul>
            </div>
        </dialog>
    );
}
