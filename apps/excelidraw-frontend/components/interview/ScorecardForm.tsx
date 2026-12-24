"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { createDraft } from "@/lib/draft";
import type { Guide, HumanReview, Track } from "@/lib/interviews-api";
import { MAX_SUMMARY_LENGTH, RUBRIC, SCORE_LEVELS } from "@/lib/rubric";
import { ErrorNote } from "./ErrorNote";

interface Scorecard { scores: Record<string, number>; summary: string }

function isScorecard(value: unknown): value is Scorecard {
    const card = value as Scorecard | null;
    return typeof card?.summary === "string" && typeof card.scores === "object" && card.scores !== null;
}

/** Saved only on request, because saving stops sharing the scorecard with the candidate. */
export function ScorecardForm({ roomId, userId, track, practice = false, saved, rubric, onSaved }: {
    roomId: string;
    userId: string;
    track: Track | null;
    /** Someone scoring their own practice. */
    practice?: boolean;
    /** This interviewer's own scorecard, if they have one. */
    saved: HumanReview | undefined;
    /** What weak and strong look like for this problem, if we have it. */
    rubric: Guide["rubric"] | undefined;
    onSaved: () => void;
}) {
    const api = useInterviewsApi();
    const draft = useMemo(
        () => createDraft(() => window.localStorage, `qd-scorecard:${userId}:${roomId}`, isScorecard),
        [roomId, userId]
    );
    const [restored] = useState(() => draft.read());
    const [card, setCard] = useState<Scorecard>(
        () => restored ?? { scores: saved?.scores ?? {}, summary: saved?.summary ?? "" }
    );
    const [dirty, setDirty] = useState(restored !== null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);

    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const edit = (change: Partial<Scorecard>) => {
        const next = { ...card, ...change };
        setCard(next);
        setDirty(true);
        draft.write(next);
    };

    const save = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        const missing = RUBRIC.filter(({ key }) => !card.scores[key]).map(({ label }) => label);
        const summary = card.summary.trim();
        if (missing.length > 0) return setProblem(`Still to score: ${missing.join(", ")}.`);
        if (!summary) return setProblem("Write a short summary first.");
        if (summary.length > MAX_SUMMARY_LENGTH) {
            return setProblem(`The summary is too long. Remove ${(summary.length - MAX_SUMMARY_LENGTH).toLocaleString()} characters.`);
        }
        setProblem(null);
        setBusy(true);
        try {
            await api.saveScorecard(roomId, { scores: card.scores, summary });
            draft.clear();
            setDirty(false);
            onSaved();
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="iv-panel-section" aria-labelledby="iv-score-title">
            <h3 id="iv-score-title">{practice ? "Score yourself" : "Scorecard"}</h3>
            {practice && <p className="iv-hint">Do this before you open the model answer. An honest score shows you what to practise next.</p>}
            <dl className="iv-levels">
                {SCORE_LEVELS.map((level) => (
                    <div key={level.value}><dt>{level.value} {level.name}</dt><dd>{level.meaning}</dd></div>
                ))}
            </dl>
            {track === "HLD" && (
                <p className="iv-hint">These items were written for low-level design. For this interview, score the closest match.</p>
            )}
            {restored && dirty && <p className="iv-hint">We restored a scorecard you had not saved.</p>}

            <form onSubmit={save}>
                {/* Disabled while saving, so nothing typed during a save can be missed. */}
                <fieldset className="iv-plain" disabled={busy}>
                    {RUBRIC.map(({ key, label, looksAt }) => (
                        <fieldset key={key} className="iv-score">
                            <legend>{label}</legend>
                            <p id={`iv-${key}-hint`} className="iv-hint">{looksAt}</p>
                            {rubric?.[key] && (
                                <dl className="iv-anchors">
                                    <div><dt>Weak</dt><dd>{rubric[key].weak}</dd></div>
                                    <div><dt>Strong</dt><dd>{rubric[key].strong}</dd></div>
                                </dl>
                            )}
                            <div className="iv-score-options">
                                {SCORE_LEVELS.map(({ value, name }) => (
                                    <label key={value}>
                                        <input
                                            type="radio"
                                            name={`iv-${key}`}
                                            value={value}
                                            aria-describedby={`iv-${key}-hint`}
                                            checked={card.scores[key] === value}
                                            onChange={() => edit({ scores: { ...card.scores, [key]: value } })}
                                        />
                                        <span><b>{value}</b> {name}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    ))}

                    <label className="iv-label" htmlFor="iv-summary">Summary</label>
                    <p id="iv-summary-hint" className="iv-hint">{practice ? "What went well, and what will you do differently next time?" : "Say what you saw. The candidate can read this if you share it."}</p>
                    <textarea
                        id="iv-summary"
                        className="iv-input"
                        rows={5}
                        aria-describedby="iv-summary-hint"
                        value={card.summary}
                        onChange={(e) => edit({ summary: e.target.value })}
                    />
                </fieldset>

                {saved?.shared && dirty && (
                    <p className="iv-hint">The candidate can see your last version. Saving hides it until you share it again.</p>
                )}
                {problem && <p role="alert" className="iv-status is-problem">{problem}</p>}
                {error !== null && <ErrorNote error={error} />}
                <button type="submit" className="iv-btn" disabled={busy}>{busy ? "Saving…" : practice ? "Save my score" : "Save scorecard"}</button>
                <p role="status" className="iv-status">
                    {busy ? "" : dirty ? "Not saved yet" : saved ? "Saved" : ""}
                </p>
            </form>
        </section>
    );
}
