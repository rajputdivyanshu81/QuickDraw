"use client";

import { useState, type FormEvent } from "react";
import { ErrorNote } from "@/components/interview/ErrorNote";
import type { CandidateDetails } from "@/lib/interviews-api";

export const NO_DETAILS: CandidateDetails = { name: "", email: "", position: "", notes: "" };

/** For a new candidate, and to change one. */
export function CandidateForm({ start, saveName, returnTo, onSave, onClose }: {
    start: CandidateDetails;
    saveName: string;
    returnTo: string;
    /** Resolves with what the person still has to know, or with nothing when it is saved. */
    onSave: (details: CandidateDetails) => Promise<string | void>;
    onClose: () => void;
}) {
    const [form, setForm] = useState(start);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);
    const edit = (change: Partial<CandidateDetails>) => setForm((current) => ({ ...current, ...change }));

    const save = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setProblem(form.name.trim() ? null : "Enter a name.");
        if (!form.name.trim()) return;
        setBusy(true);
        try {
            const answer = await onSave(form);
            if (!answer) return;
            setProblem(answer);
        } catch (e) {
            setError(e);
        }
        setBusy(false);
    };

    return (
        <form className="iv-form tm-form" onSubmit={save}>
            <div className="tm-pair">
                <div>
                    <label className="iv-label" htmlFor="cd-name">Name</label>
                    <input id="cd-name" className="iv-input" required autoFocus autoComplete="off" maxLength={120} value={form.name} onChange={(e) => edit({ name: e.target.value })} />
                </div>
                <div>
                    <label className="iv-label" htmlFor="cd-position">Position (optional)</label>
                    <input id="cd-position" className="iv-input" autoComplete="off" maxLength={120} placeholder="Backend engineer" value={form.position} onChange={(e) => edit({ position: e.target.value })} />
                </div>
            </div>
            <div>
                <label className="iv-label" htmlFor="cd-email">Email (optional)</label>
                <input id="cd-email" className="iv-input" type="email" autoComplete="off" maxLength={254} aria-describedby="cd-email-hint" value={form.email} onChange={(e) => edit({ email: e.target.value })} />
                <p id="cd-email-hint" className="iv-hint">Rounds you plan show up for them when they sign in with this address.</p>
            </div>
            <div>
                <label className="iv-label" htmlFor="cd-notes">Notes (optional)</label>
                <textarea id="cd-notes" className="iv-input" rows={5} maxLength={10_000} aria-describedby="cd-notes-hint" value={form.notes} onChange={(e) => edit({ notes: e.target.value })} />
                <p id="cd-notes-hint" className="iv-hint">Only your team can read these. The candidate never sees them.</p>
            </div>
            {problem && <p role="alert" className="iv-alert">{problem}</p>}
            {error !== null && <ErrorNote error={error} returnTo={returnTo} />}
            <div className="iv-row">
                <button type="submit" className="qd-btn" disabled={busy}>{busy ? "Saving…" : saveName}</button>
                <button type="button" className="iv-link" disabled={busy} onClick={onClose}>Cancel</button>
            </div>
        </form>
    );
}
