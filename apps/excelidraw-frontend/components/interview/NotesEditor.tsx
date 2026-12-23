"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { createDraft } from "@/lib/draft";
import { InterviewApiError, errorMessage } from "@/lib/interviews-api";
import { MAX_NOTE_LENGTH, NotesAutosave, isNoteDraft, type NotesState } from "@/lib/notes-autosave";
import { ErrorNote } from "./ErrorNote";

/** Private notes for one interviewer, saved while they type. */
export function NotesEditor({ roomId, userId }: { roomId: string; userId: string }) {
    const api = useInterviewsApi();
    const [notes, setNotes] = useState<NotesAutosave | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let opened: NotesAutosave | null = null;
        let closed = false;
        setError(null);
        setNotes(null);

        NotesAutosave.open({
            load: async () => {
                const mine = (await api.notes(roomId)).notes.find((note) => note.authorId === userId);
                return { body: mine?.body ?? "", updatedAt: mine?.updatedAt ?? null };
            },
            save: (body) => api.saveNotes(roomId, body),
            draft: createDraft(() => window.localStorage, `qd-notes:${userId}:${roomId}`, isNoteDraft),
            isRetryable: (e) => !(e instanceof InterviewApiError) || e.retryable,
        }).then(
            (result) => {
                if (closed) return;
                opened = result;
                setNotes(result);
            },
            (e) => { if (!closed) setError(e); }
        );

        const saveNow = () => { if (opened?.hasUnsavedText) void opened.flush(); };
        const saveWhenHidden = () => { if (document.hidden) saveNow(); };
        const warn = (e: BeforeUnloadEvent) => { if (opened?.hasUnsavedText) e.preventDefault(); };
        window.addEventListener("online", saveNow);
        window.addEventListener("beforeunload", warn);
        document.addEventListener("visibilitychange", saveWhenHidden);
        return () => {
            closed = true;
            opened?.dispose();
            window.removeEventListener("online", saveNow);
            window.removeEventListener("beforeunload", warn);
            document.removeEventListener("visibilitychange", saveWhenHidden);
        };
    }, [api, roomId, userId, attempt]);

    return (
        <section className="iv-panel-section" aria-labelledby="iv-notes-title">
            <h3 id="iv-notes-title">Private notes</h3>
            <p id="iv-notes-hint" className="iv-hint">Only interviewers can read these. The candidate never sees them.</p>
            {notes
                ? <Editor notes={notes} />
                : error
                    ? <ErrorNote error={error} onRetry={() => setAttempt((n) => n + 1)} />
                    : <p role="status" className="iv-hint">Loading your notes…</p>}
        </section>
    );
}

function statusText({ status, text, error }: NotesState): string {
    switch (status) {
        case "saved": return text ? "Saved" : "Saves as you type";
        case "unsaved": return "Not saved yet";
        case "saving": return "Saving…";
        case "too-long":
            return `Too long to save. Remove ${(text.length - MAX_NOTE_LENGTH).toLocaleString()} characters.`;
        case "failed": return `Not saved. ${errorMessage(error)} Your text is kept in this browser.`;
        case "conflict": return "Not saved. These notes were changed in another tab or device.";
    }
}

function Editor({ notes }: { notes: NotesAutosave }) {
    const state = useSyncExternalStore(notes.subscribe, notes.getState, notes.getState);
    const save = useCallback(() => { void notes.flush(); }, [notes]);
    const isProblem = state.status === "failed" || state.status === "too-long" || state.status === "conflict";

    return (
        <>
            {state.restored && <p className="iv-hint">We restored text that had not been saved.</p>}
            <textarea
                className="iv-input"
                rows={9}
                aria-labelledby="iv-notes-title"
                aria-describedby="iv-notes-hint iv-notes-status"
                aria-invalid={state.status === "too-long"}
                placeholder="What did they do well? What was missing?"
                value={state.text}
                onChange={(e) => notes.setText(e.target.value)}
                onBlur={save}
            />
            <p id="iv-notes-status" role="status" className={isProblem ? "iv-status is-problem" : "iv-status"}>
                {statusText(state)}
            </p>
            {state.status === "failed" && <button type="button" className="iv-link" onClick={save}>Save now</button>}
            {state.status === "conflict" && (
                <div className="iv-conflict">
                    <p>The other version:</p>
                    <pre tabIndex={0} aria-label="The other version">{state.theirs || "(empty)"}</pre>
                    <div className="iv-row">
                        <button type="button" className="iv-link" onClick={() => notes.keepMine()}>Keep mine</button>
                        <button type="button" className="iv-link" onClick={() => notes.useTheirs()}>Use the other version</button>
                    </div>
                </div>
            )}
        </>
    );
}
