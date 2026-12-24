"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DEFAULT_ROUND_MINUTES, ROUND_MINUTES, type RoundMinutes } from "@repo/common/interview";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { interviewRoomPath } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import type { Page } from "@/lib/schedule";
import { ErrorNote } from "./ErrorNote";
import { EarlierList } from "./InterviewList";
import { FIRST_QUESTION, QuestionPicker, ownQuestion, useQuestionPicker } from "./QuestionPicker";

const HERE = "/interviews/practice";

/** Working through a question alone. */
export function Practice() {
    const api = useInterviewsApi();
    const list = useLoad<Page<Interview>>(api.list);
    return (
        <>
            <h1>HLD and LLD</h1>
            <p className="iv-lead">Practise a design round. Pick a problem and work through it alone, with hints when you are stuck. Score yourself, then read a model answer.</p>
            <div className="iv-columns iv-columns-even">
                <PracticeForm />
                <EarlierList title="Your practice so far" list={list} only="solo" empty="No practice yet. Pick a question and start." />
            </div>
        </>
    );
}

function PracticeForm() {
    const router = useRouter();
    const api = useInterviewsApi();
    const picker = useQuestionPicker(ownQuestion(useSearchParams().get("question")) ?? FIRST_QUESTION);
    const [minutes, setMinutes] = useState<RoundMinutes>(DEFAULT_ROUND_MINUTES);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const start = async (e: FormEvent) => {
        e.preventDefault();
        if (!picker.choice || !picker.isReady) return;
        setBusy(true);
        setError(null);
        try {
            const { interview } = await api.create({ mode: "solo", roundMinutes: minutes, aiEnabled: false, ...picker.choice });
            // Stay busy until the room opens, so a second click cannot create another.
            router.push(interviewRoomPath(interview.roomId));
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <section aria-labelledby="iv-new-title">
            <h2 id="iv-new-title">Start a new one</h2>
            <form className="iv-form" onSubmit={start}>
                <QuestionPicker picker={picker} returnTo={HERE} />
                <fieldset className="iv-plain">
                    <legend className="iv-label">Length</legend>
                    <div className="iv-choice iv-choice-row">
                        {ROUND_MINUTES.map((m) => (
                            <label key={m}>
                                <input type="radio" name="minutes" checked={minutes === m} onChange={() => setMinutes(m)} />
                                <span>{m ? `${m} min` : "No timer"}</span>
                            </label>
                        ))}
                    </div>
                    <p className="iv-hint">
                        {minutes === 90 ? "Most of the time is for code, as in a machine coding round." : minutes === 0 ? "Take as long as you like for each stage." : "Each stage gets its share of the time."}
                    </p>
                </fieldset>
                {error !== null && <ErrorNote error={error} returnTo={HERE} />}
                <button type="submit" className="qd-btn" disabled={busy || !picker.isReady}>{busy ? "Creating…" : "Start practising"}</button>
            </form>
        </section>
    );
}
