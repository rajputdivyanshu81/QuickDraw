"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { MAX_CODE_CHARS, MAX_DIAGRAM_CHARS, type AiReview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";
import { ReviewCard } from "./ReviewCard";

/** Asks the AI for feedback on the work. Runs only when someone clicks the button. */
export function AiReviewRequest({ roomId, diagramText = "", codeText = "", solo, saved, onCreated }: {
    roomId: string;
    diagramText?: string;
    codeText?: string;
    /** Practising alone, so there is no candidate to share with. */
    solo: boolean;
    /** The newest saved feedback. */
    saved?: AiReview;
    onCreated: () => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [created, setCreated] = useState<AiReview | null>(null);
    const review = created ?? saved;
    const isCut = diagramText.length > MAX_DIAGRAM_CHARS || codeText.length > MAX_CODE_CHARS;

    const request = async () => {
        setBusy(true);
        setError(null);
        try {
            setCreated((await api.requestAiReview(roomId, { diagram: diagramText, code: codeText })).review);
            onCreated();
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="iv-panel-section" aria-labelledby="iv-ai-review-title">
            <h3 id="iv-ai-review-title">AI feedback</h3>
            <p className="iv-hint">Sends the diagram, code and shared notes to an AI for written feedback. {!solo && "The candidate sees it only if you share it."}</p>
            {isCut && <p className="iv-hint">This work is long, so the AI will read only the first part.</p>}
            <button type="button" className="iv-btn iv-btn-quiet" disabled={busy} onClick={request}>
                {busy ? "Reading the work…" : review ? "Get new AI feedback" : "Get AI feedback"}
            </button>
            <p role="status" className="iv-status">{busy ? "This can take a minute." : created ? (solo ? "Feedback saved." : "Feedback saved to the report.") : ""}</p>
            {error !== null && <ErrorNote error={error} />}
            {review && <ReviewCard review={review} />}
        </section>
    );
}
