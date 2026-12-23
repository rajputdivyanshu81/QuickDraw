"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { missingFrom, type Question } from "@repo/common/interview";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { createDraft } from "@/lib/draft";
import type { SavedQuestion } from "@/lib/interviews-api";
import { MAX_FOLLOW_UPS, cannotSave, isQuestionForm, toForm, toQuestion, type QuestionForm } from "@/lib/question-form";
import { ErrorNote } from "./ErrorNote";

const same = (a: QuestionForm, b: QuestionForm) => JSON.stringify(toQuestion(a)) === JSON.stringify(toQuestion(b));

export function QuestionEditor({ userId, draftKey, saved, start, isBuiltInCopy, onSaved }: {
    userId: string;
    draftKey: string;
    /** Undefined until it is saved for the first time. */
    saved: SavedQuestion | undefined;
    start: Question;
    isBuiltInCopy: boolean;
    onSaved: (question: SavedQuestion) => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    // Kept in this browser as well, so a closed tab loses nothing
    const draft = useMemo(() => createDraft(() => window.localStorage, `qd-question:${userId}:${draftKey}`, isQuestionForm), [userId, draftKey]);
    const [restored, setRestored] = useState(() => draft.read());
    const [form, setForm] = useState<QuestionForm>(() => restored ?? toForm(start));
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [justSaved, setJustSaved] = useState(false);

    const dirty = saved ? !same(form, toForm(saved.question)) : !same(form, toForm(start)) || isBuiltInCopy;
    const missing = missingFrom(toQuestion(form));

    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const edit = (change: Partial<QuestionForm>) => {
        const next = { ...form, ...change };
        setForm(next);
        setJustSaved(false);
        setProblem(null);
        draft.write(next);
    };
    const editFollowUp = (index: number, change: Partial<QuestionForm["followUps"][number]>) =>
        edit({ followUps: form.followUps.map((f, i) => (i === index ? { ...f, ...change } : f)) });

    const save = async (e: FormEvent) => {
        e.preventDefault();
        const reason = cannotSave(form);
        setProblem(reason);
        setError(null);
        if (reason) return;
        setBusy(true);
        try {
            const result = await api.saveQuestion(toQuestion(form), saved?.id);
            draft.clear();
            setRestored(null);
            setForm(toForm(result.question));
            setJustSaved(true);
            await onSaved(result);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    const discard = () => {
        draft.clear();
        setRestored(null);
        setForm(toForm(saved?.question ?? start));
    };

    return (
        <>
            <Link href="/interviews/questions" className="iv-back">My questions</Link>
            <h1>{saved ? "Edit question" : "New question"}</h1>
            <p className="iv-lead">
                {missing.length > 0 ? `Draft. To use it in an interview, add ${missing.join(" and ")}.` : "This question is ready to use."}
                {isBuiltInCopy && " Hints and model answers of built-in questions are not copied, so add your own notes below."}
            </p>
            {restored && dirty && (
                <p className="iv-hint" role="status">
                    We restored changes you had not saved. <button type="button" className="iv-link" onClick={discard}>Throw them away</button>
                </p>
            )}

            <form className="iv-form" onSubmit={save}>
                <fieldset className="iv-plain iv-columns iv-columns-even" disabled={busy}>
                    <section aria-labelledby="iv-q-public" className="iv-fields">
                        <div>
                            <h2 id="iv-q-public">What the candidate sees</h2>
                            <p className="iv-hint">It appears when you start the interview.</p>
                        </div>
                        <div className="iv-title-row">
                            <div>
                                <label className="iv-label" htmlFor="iv-q-title">Title</label>
                                <input id="iv-q-title" className="iv-input" maxLength={120} placeholder="Design a coffee machine" value={form.title} onChange={(e) => edit({ title: e.target.value })} />
                            </div>
                            <div>
                                <label className="iv-label" htmlFor="iv-q-difficulty">Difficulty</label>
                                <select id="iv-q-difficulty" className="iv-input" value={form.difficulty} onChange={(e) => edit({ difficulty: e.target.value as Question["difficulty"] })}>
                                    <option>Easy</option><option>Medium</option><option>Hard</option>
                                </select>
                            </div>
                        </div>
                        <Text id="description" label="Description" hint="Two or three sentences: who needs this, and what for." rows={4} max={5000} value={form.description} onChange={(description) => edit({ description })} />
                        <Text id="requirements" label="Requirements" hint="One on each line. Leave something open, so there is something to ask about." rows={7} value={form.requirements} onChange={(requirements) => edit({ requirements })} />
                        <Text id="constraints" label="Constraints (optional)" hint="One on each line, such as what to leave out." rows={4} value={form.constraints} onChange={(constraints) => edit({ constraints })} />
                    </section>

                    <section aria-labelledby="iv-q-private" className="iv-fields">
                        <div>
                            <h2 id="iv-q-private">Only for interviewers</h2>
                            <p className="iv-hint">The candidate never sees your notes or what to look for.</p>
                        </div>
                        <Text id="notes" label="Notes (optional)" hint="Answers to likely questions, and what a good design looks like." rows={7} max={20_000} value={form.notes} onChange={(notes) => edit({ notes })} />
                        <div>
                            <h3>New requirements for later (optional)</h3>
                            <p className="iv-hint">You reveal these one at a time, to see how the design handles change.</p>
                            {form.followUps.map((followUp, i) => (
                                <fieldset key={i} className="iv-plain iv-follow-up">
                                    <legend className="iv-label">Requirement {i + 1}</legend>
                                    <textarea className="iv-input" rows={2} maxLength={1000} aria-label={`Requirement ${i + 1}, shown to the candidate`} placeholder="What the candidate will read" value={followUp.prompt} onChange={(e) => editFollowUp(i, { prompt: e.target.value })} />
                                    <textarea className="iv-input" rows={2} maxLength={1000} aria-label={`What to look for in requirement ${i + 1}, private`} placeholder="Private: what to look for" value={followUp.lookFor} onChange={(e) => editFollowUp(i, { lookFor: e.target.value })} />
                                    <button type="button" className="iv-link" onClick={() => edit({ followUps: form.followUps.filter((_, at) => at !== i) })}>Remove requirement {i + 1}</button>
                                </fieldset>
                            ))}
                            {form.followUps.length < MAX_FOLLOW_UPS && (
                                <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" onClick={() => edit({ followUps: [...form.followUps, { prompt: "", lookFor: "" }] })}>
                                    Add a requirement
                                </button>
                            )}
                        </div>
                    </section>
                </fieldset>

                <div>
                    {problem && <p role="alert" className="iv-status is-problem">{problem}</p>}
                    {error !== null && <ErrorNote error={error} returnTo="/interviews/questions" />}
                    <div className="iv-row iv-save">
                        <button type="submit" className="qd-btn" disabled={busy || (!dirty && !!saved)}>
                            {busy ? "Saving…" : missing.length > 0 ? "Save draft" : "Save question"}
                        </button>
                        {saved && !dirty && saved.missing.length === 0 && <Link className="iv-link" href={`/interviews/schedule?question=${saved.id}`}>Use in an interview</Link>}
                        <span role="status" className="iv-hint">{justSaved && !dirty ? "Saved" : dirty && !busy ? "Not saved yet" : ""}</span>
                    </div>
                </div>
            </form>
        </>
    );
}

function Text({ id, label, hint, rows, max, value, onChange }: {
    id: string; label: string; hint: string; rows: number; max?: number; value: string; onChange: (value: string) => void;
}) {
    return (
        <div>
            <label className="iv-label" htmlFor={`iv-q-${id}`}>{label}</label>
            <textarea id={`iv-q-${id}`} className="iv-input" aria-describedby={`iv-q-${id}-hint`} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
            <p id={`iv-q-${id}-hint`} className="iv-hint">{hint}</p>
        </div>
    );
}
