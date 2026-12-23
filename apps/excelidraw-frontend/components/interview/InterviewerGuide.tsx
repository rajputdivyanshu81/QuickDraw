"use client";

import { useState } from "react";
import type { Guide, OwnGuide } from "@/lib/interviews-api";

/** One good answer to the problem. Interviewers get it as a guide, and people practising once they have finished. */
export function InterviewerGuide({ guide, practice = false, onAsked }: {
    guide: Guide;
    practice?: boolean;
    /** Writes in the private notes that the candidate asked this. */
    onAsked?: (question: string) => void;
}) {
    const [asked, setAsked] = useState<string[]>([]);
    return (
        <details className="iv-panel-section iv-guide">
            <summary>{practice ? "Model answer" : "Interviewer guide"}</summary>
            {!practice && <p className="iv-hint">The candidate can&apos;t see this. Close it before you share your screen.</p>}
            <p>{guide.alternativeDesigns}</p>
            <h4>{practice ? "What you could have asked" : "If they ask"}</h4>
            <dl>
                {guide.clarifications.map((c) => (
                    <div key={c.question}>
                        <dt>{c.question}</dt>
                        <dd>{c.answer}</dd>
                        {onAsked && (
                            <dd>
                                <button
                                    type="button"
                                    className="iv-link"
                                    disabled={asked.includes(c.question)}
                                    aria-label={`They asked this: ${c.question}`}
                                    onClick={() => { onAsked(c.question); setAsked([...asked, c.question]); }}
                                >
                                    {asked.includes(c.question) ? "Added to your notes" : "They asked this"}
                                </button>
                            </dd>
                        )}
                    </div>
                ))}
            </dl>
            <h4>Classes</h4>
            <dl>{guide.entities.map((e, i) => <div key={i}><dt>{e.name}</dt><dd>{e.responsibility}</dd></div>)}</dl>
            <h4>Relationships</h4>
            <dl>{guide.relationships.map((r, i) => <div key={i}><dt>{r.from} to {r.to}, {r.kind}</dt><dd>{r.note}</dd></div>)}</dl>
            <h4>Useful patterns</h4>
            <dl>{guide.patterns.map((p, i) => <div key={i}><dt>{p.name}</dt><dd>{p.why}</dd></div>)}</dl>
            <h4>Common mistakes</h4>
            <ul>{guide.commonMistakes.map((mistake, i) => <li key={i}>{mistake}</li>)}</ul>
            {practice && <FollowUpAnswers followUps={guide.followUps} />}
        </details>
    );
}

/** The private part of a question someone wrote themselves. */
export function OwnQuestionGuide({ guide, practice = false }: { guide: OwnGuide; practice?: boolean }) {
    if (!guide.notes && !practice) return null;
    return (
        <details className="iv-panel-section iv-guide" open={!practice}>
            <summary>{practice ? "Your answer notes" : "Notes on this question"}</summary>
            {!practice && <p className="iv-hint">The candidate can&apos;t see this. Close it before you share your screen.</p>}
            <p className="iv-text">{guide.notes || "This question has no answer notes."}</p>
            {practice && <FollowUpAnswers followUps={guide.followUps} />}
        </details>
    );
}

function FollowUpAnswers({ followUps }: { followUps: Guide["followUps"] }) {
    if (followUps.length === 0) return null;
    return (
        <>
            <h4>New requirements</h4>
            <dl>{followUps.map((f) => <div key={f.prompt}><dt>{f.prompt}</dt><dd>{f.lookFor}</dd></div>)}</dl>
        </>
    );
}
