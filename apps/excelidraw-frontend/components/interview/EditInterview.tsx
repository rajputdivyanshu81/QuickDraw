"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { hasQuestion, problemTitle } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import { readSchedule } from "@/lib/schedule";
import { ErrorNote } from "./ErrorNote";
import { QuestionPicker, useQuestionPicker } from "./QuestionPicker";
import { ScheduleFields, formOf } from "./ScheduleFields";

/** Changes an interview that has not started. */
export function EditInterview({ interview, onClose, onSaved }: {
    interview: Interview;
    onClose: () => void;
    onSaved: () => unknown;
}) {
    const api = useInterviewsApi();
    const dialog = useRef<HTMLDialogElement>(null);
    const [form, setForm] = useState(() => formOf(interview));
    // An own question comes back as a copy without its id, so the menu cannot show which one it was
    const picker = useQuestionPicker(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);

    // The native dialog gives us the focus trap and gives focus back
    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);

    const save = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        const read = readSchedule(form, Date.now(), interview.startsAt);
        setProblem("problem" in read ? read.problem : null);
        if ("problem" in read || !picker.isReady) return;
        setBusy(true);
        let planSaved = false;
        try {
            await api.saveSchedule(interview.roomId, { ...read.schedule, roundMinutes: form.minutes });
            planSaved = true;
            if (picker.choice) await api.chooseQuestion(interview.roomId, picker.choice);
            await onSaved();
            onClose();
        } catch (e) {
            setError(e);
            setBusy(false);
            if (planSaved) {
                setProblem("The question was not saved. Everything else was.");
                void onSaved();
            }
        }
    };

    return (
        <dialog ref={dialog} className="qd-modal" aria-labelledby="iv-edit-title" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
            <div className="qd-modal-body">
                <header>
                    <h2 id="iv-edit-title">Edit interview</h2>
                    <button type="button" className="qd-icon-btn" aria-label="Close without saving" disabled={busy} onClick={onClose}><X size={20} /></button>
                </header>
                <form className="iv-form" onSubmit={save}>
                    <ScheduleFields form={form} onChange={(change) => setForm((current) => ({ ...current, ...change }))} original={interview.startsAt} />
                    <QuestionPicker
                        picker={picker}
                        none={hasQuestion(interview)
                            ? { name: "Keep the question", about: `Now: ${problemTitle(interview)}.` }
                            : { name: "Choose later", about: "You can choose it in the room, before you start." }}
                    />
                    <p className="iv-hint">An invitation you sent before still shows the old plan. Tell the candidate about changes.</p>
                    {problem && <p role="alert" className="iv-alert">{problem}</p>}
                    {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
                    <div className="iv-row">
                        <button type="submit" className="qd-btn" disabled={busy || !picker.isReady}>{busy ? "Saving…" : "Save changes"}</button>
                        <button type="button" className="qd-btn qd-btn-quiet" disabled={busy} onClick={onClose}>Discard changes</button>
                    </div>
                </form>
            </div>
        </dialog>
    );
}
