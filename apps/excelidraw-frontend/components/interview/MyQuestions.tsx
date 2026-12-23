"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { LLD_PROBLEMS } from "@/config/lld-problems";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import type { SavedQuestion } from "@/lib/interviews-api";
import { EMPTY_QUESTION } from "@/lib/question-form";
import { ErrorNote } from "./ErrorNote";
import { QuestionEditor } from "./QuestionEditor";

const LIST = "/interviews/questions";

/** Questions someone wrote for their own interviews. The address says which one is open, so Back works. */
export function MyQuestions() {
    const api = useInterviewsApi();
    const router = useRouter();
    const { userId } = useAuth();
    const params = useSearchParams();
    const { data, error, reload } = useLoad(api.questions);
    const editId = Number(params.get("edit")) || null;
    const copyId = params.get("copy");
    const isOpen = !!editId || !!copyId || params.has("new");

    if (!data || !userId) {
        return (
            <>
                <Link href={isOpen ? LIST : "/interviews"} className="iv-back">{isOpen ? "My questions" : "All interviews"}</Link>
                <h1>My questions</h1>
                {error !== null
                    ? <ErrorNote error={error} onRetry={reload} returnTo={LIST} />
                    : <p role="status" className="iv-empty">Loading your questions…</p>}
            </>
        );
    }

    if (isOpen) {
        const saved = data.questions.find((q) => q.id === editId);
        // A built-in question has a word as its id, one of mine a number
        const source = LLD_PROBLEMS.find((p) => p.id === copyId) ?? data.questions.find((q) => String(q.id) === copyId)?.question;
        if ((editId && !saved) || (copyId && !source)) {
            return (
                <>
                    <Link href={LIST} className="iv-back">My questions</Link>
                    <h1>Question not found</h1>
                    <p className="iv-lead">It may have been deleted.</p>
                </>
            );
        }
        const { title, difficulty, description, requirements, constraints } = source ?? EMPTY_QUESTION;
        const start = saved?.question ?? {
            ...EMPTY_QUESTION, ...(source && "followUps" in source && { followUps: source.followUps, notes: source.notes }),
            title: source ? `${title} (copy)`.slice(0, 120) : "", difficulty, description, requirements, constraints,
        };
        return (
            <QuestionEditor
                key={editId ?? copyId ?? "new"}
                userId={userId}
                draftKey={editId ? String(editId) : copyId ? `copy-${copyId}` : "new"}
                saved={saved}
                start={start}
                isBuiltInCopy={LLD_PROBLEMS.some((p) => p.id === copyId)}
                onSaved={async (question) => {
                    await reload();
                    if (question.id !== editId) router.replace(`${LIST}?edit=${question.id}`);
                }}
            />
        );
    }

    return (
        <>
            <Link href="/interviews" className="iv-back">All interviews</Link>
            <div className="iv-title">
                <div>
                    <h1>My questions</h1>
                    <p className="iv-lead">Write questions for your own interviews. Only you can see them here. Save a draft and finish it whenever you like.</p>
                </div>
                <Link href={`${LIST}?new=1`} className="qd-btn">Write a question</Link>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={LIST} />}
            {data.questions.length === 0
                ? <p className="iv-empty">No questions yet. Write one, or choose a built-in question on the <Link href="/interviews/practice">practice page</Link> and select Copy and edit this one.</p>
                : (
                    <ul className="iv-list">
                        {data.questions.map((q) => <Row key={q.id} item={q} onChanged={reload} />)}
                    </ul>
                )}
        </>
    );
}

function Row({ item: { id, question, missing, updatedAt }, onChanged }: { item: SavedQuestion; onChanged: () => Promise<unknown> }) {
    const api = useInterviewsApi();
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const title = question.title || "Untitled";

    const remove = async () => {
        setBusy(true);
        setError(null);
        try {
            await api.deleteQuestion(id);
        } catch (e) {
            setError(e);
        }
        await onChanged();
        setBusy(false);
        setConfirming(false);
    };

    return (
        <li className="iv-question">
            <div>
                <Link href={`${LIST}?edit=${id}`}><strong>{title}</strong></Link>
                <small>
                    {missing.length > 0 ? `Draft. Still needs ${missing.join(" and ")}.` : `Ready to use, ${question.difficulty}.`} Saved {formatDate(updatedAt)}
                </small>
                {error !== null && <ErrorNote error={error} />}
            </div>
            {confirming
                ? (
                    <span className="iv-row">
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete it"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>
                        <small>Interviews that already use it are not affected.</small>
                    </span>
                )
                : (
                    <span className="iv-row">
                        {missing.length === 0 && <Link className="iv-link" href={`/interviews/schedule?question=${id}`} aria-label={`Use ${title} in an interview`}>Use in an interview</Link>}
                        <Link className="iv-link" href={`${LIST}?edit=${id}`} aria-label={`Edit ${title}`}>Edit</Link>
                        <Link className="iv-link" href={`${LIST}?copy=${id}`} aria-label={`Copy ${title}`}>Copy</Link>
                        <button type="button" className="iv-link" aria-label={`Delete ${title}`} onClick={() => setConfirming(true)}>Delete</button>
                    </span>
                )}
        </li>
    );
}
