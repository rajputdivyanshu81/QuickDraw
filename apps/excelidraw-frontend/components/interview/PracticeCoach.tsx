"use client";

import { useState } from "react";
import type { InterviewStage } from "@repo/common/types";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { coachingFor } from "@/lib/coaching";
import { stagesFor } from "@/lib/interview-stages";
import type { LiveInterview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

/** For practising alone: what to do in this stage, and small hints when stuck. */
export function PracticeCoach({ roomId, interview, stage, onClues }: {
    roomId: string;
    interview: LiveInterview;
    stage: InterviewStage;
    onClues: (clues: NonNullable<LiveInterview["clues"]>) => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    if (stage === "DONE") return null;

    const { shown, total } = interview.clues?.[stage] ?? { shown: [], total: 0 };
    const used = Object.values(interview.clues ?? {}).reduce((sum, clues) => sum + clues.shown.length, 0);
    const label = stagesFor(interview.track).find((s) => s.id === stage)?.label;

    const ask = async () => {
        setBusy(true);
        setError(null);
        try {
            onClues({ ...interview.clues, [stage]: await api.clue(roomId, stage, shown.length) });
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="iv-panel-section" aria-labelledby="iv-coach-title">
            <h3 id="iv-coach-title">{label}: what a good candidate does now</h3>
            <ul className="iv-coach">{coachingFor(interview.track, stage).map((tip) => <li key={tip}>{tip}</li>)}</ul>
            <div role="status">
                {shown.length > 0 && <ol className="iv-followups">{shown.map((clue, i) => <li key={i}>{clue}</li>)}</ol>}
            </div>
            {error !== null && <ErrorNote error={error} />}
            {total > 0 && (
                <button type="button" className="iv-btn iv-btn-quiet" disabled={busy || shown.length >= total} onClick={ask}>
                    {busy ? "One moment…" : shown.length >= total ? "No more hints for this stage" : "I'm stuck"}
                </button>
            )}
            {stage === "EXTEND" && total === 0 && interview.followUpCount > 0 && (
                <p className="iv-hint">Hints appear here once you reveal a requirement.</p>
            )}
            {used > 0 && <p className="iv-hint">{used === 1 ? "1 hint" : `${used} hints`} used in this practice.</p>}
        </section>
    );
}
