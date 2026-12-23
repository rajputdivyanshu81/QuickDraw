"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { hasQuestion, problemTitle } from "@/lib/interview-labels";
import type { LiveInterview } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";
import { FIRST_QUESTION, QuestionPicker, useQuestionPicker } from "./QuestionPicker";

/** For an interview without a question, or to change it before the start. */
export function QuestionChooser({ roomId, interview, onChosen, onFailed }: {
    roomId: string;
    interview: LiveInterview;
    onChosen: (interview: LiveInterview) => void;
    /** Someone may have started it, or chosen another question */
    onFailed: () => unknown;
}) {
    const [open, setOpen] = useState(false);
    const chosen = hasQuestion(interview);
    const form = <ChooserForm key={String(chosen)} roomId={roomId} onChosen={(saved) => { setOpen(false); onChosen(saved); }} onFailed={onFailed} />;

    return (
        <section className="iv-panel-section" aria-labelledby="iv-choose-title">
            <h3 id="iv-choose-title">{chosen ? "Question" : "Choose a question"}</h3>
            <p className="iv-hint" role="status">{chosen ? `${problemTitle(interview)}. ` : ""}The candidate sees it when you start.</p>
            {chosen && <button type="button" className="iv-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Keep this question" : "Change the question"}</button>}
            {(!chosen || open) && form}
        </section>
    );
}

function ChooserForm({ roomId, onChosen, onFailed }: { roomId: string; onChosen: (interview: LiveInterview) => void; onFailed: () => unknown }) {
    const api = useInterviewsApi();
    const picker = useQuestionPicker(FIRST_QUESTION);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const save = async () => {
        if (!picker.choice) return;
        setBusy(true);
        setError(null);
        try {
            onChosen((await api.chooseQuestion(roomId, picker.choice)).interview);
        } catch (e) {
            setError(e);
            void onFailed();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="iv-chooser">
            <QuestionPicker picker={picker} returnTo={`/canvas/${roomId}?interview=1`} />
            {error !== null && <ErrorNote error={error} returnTo={`/canvas/${roomId}?interview=1`} />}
            <button type="button" className="iv-btn" disabled={busy || !picker.isReady} onClick={save}>{busy ? "Saving…" : "Use this question"}</button>
        </div>
    );
}
