"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import type { Team } from "@repo/common/team";
import { LLD_PROBLEMS } from "@/config/lld-problems";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import type { SavedQuestion } from "@/lib/interviews-api";
import { EMPTY_QUESTION } from "@/lib/question-form";
import { ErrorNote } from "./ErrorNote";
import { QuestionEditor } from "./QuestionEditor";
import { byTeam } from "./QuestionPicker";

const LIST = "/interviews/questions";

/** Questions someone wrote for their own interviews. The address says which one is open, so Back works. */
export function MyQuestions() {
    const api = useInterviewsApi();
    const router = useRouter();
    const { userId } = useAuth();
    const params = useSearchParams();
    const { data, error, reload } = useLoad(api.questions);
    // Without them only the sharing is missing, so an error is not worth a message here
    const { data: mine } = useLoad(api.teams);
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
        if (saved && saved.canEdit === false) return <TeamQuestion item={saved} />;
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
                    <p className="iv-lead">Write questions for your own interviews. Only you can see them, unless you share one with a team. Save a draft and finish it whenever you like.</p>
                </div>
                <Link href={`${LIST}?new=1`} className="qd-btn">Write a question</Link>
            </div>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={LIST} />}
            {data.questions.length === 0
                ? <p className="iv-empty">No questions yet. Write one, or choose a built-in question on the <Link href="/interviews/practice">practice page</Link> and select Copy and edit this one.</p>
                : (
                    byTeam(data.questions).map(([group, questions]) => (
                        <section key={group} aria-label={group}>
                            {(mine?.teams.length || group !== "My questions") && <h2 className="iv-group">{group}</h2>}
                            <ul className="iv-list">
                                {questions.map((q) => <Row key={q.id} item={q} teams={mine?.teams ?? []} onChanged={reload} />)}
                            </ul>
                        </section>
                    ))
                )}
        </>
    );
}

/** For someone in the team who neither wrote it nor is an admin */
function TeamQuestion({ item: { id, question: q, teamName, writtenBy, missing } }: { item: SavedQuestion }) {
    return (
        <>
            <Link href={LIST} className="iv-back">My questions</Link>
            <div className="iv-title">
                <div>
                    <h1>{q.title || "Untitled"}</h1>
                    <p className="iv-lead">{q.difficulty}. A question of {teamName}{writtenBy && `, written by ${writtenBy}`}. Only its writer and the admins can change it.</p>
                </div>
                <div className="iv-row iv-actions">
                    <Link href={`${LIST}?copy=${id}`} className="iv-link">Copy and edit</Link>
                    {missing.length === 0 && <Link href={`/interviews/schedule?question=${id}`} className="qd-btn">Use in an interview</Link>}
                </div>
            </div>
            <div className="iv-columns iv-columns-even iv-section">
                <section aria-labelledby="iv-tq-public">
                    <h2 id="iv-tq-public">What the candidate sees</h2>
                    <p className="iv-text">{q.description || "No description yet."}</p>
                    <Points title="Requirements" items={q.requirements} />
                    <Points title="Constraints" items={q.constraints} />
                </section>
                <section aria-labelledby="iv-tq-private">
                    <h2 id="iv-tq-private">Only for interviewers</h2>
                    <p className="iv-text">{q.notes || "No notes."}</p>
                    <Points title="New requirements for later" items={q.followUps.map((f) => (f.lookFor ? `${f.prompt} (Look for: ${f.lookFor})` : f.prompt))} />
                </section>
            </div>
        </>
    );
}

function Points({ title, items }: { title: string; items: string[] }) {
    if (!items.length) return null;
    return (
        <>
            <h3 className="iv-group">{title}</h3>
            <ul className="iv-coach">{items.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </>
    );
}

function Row({ item, teams, onChanged }: { item: SavedQuestion; teams: Team[]; onChanged: () => Promise<unknown> }) {
    const { id, question, missing, updatedAt, teamId = null, writtenBy, isMine = true, canEdit = true } = item;
    const api = useInterviewsApi();
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const title = question.title || "Untitled";

    const run = async (work: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        } catch (e) {
            setError(e);
        }
        await onChanged();
        setBusy(false);
        setConfirming(false);
    };
    const remove = () => run(() => api.deleteQuestion(id));

    return (
        <li className="iv-question">
            <div>
                <Link href={`${LIST}?edit=${id}`}><strong>{title}</strong></Link>
                <small>
                    {missing.length > 0 ? `Draft. Still needs ${missing.join(" and ")}.` : `Ready to use, ${question.difficulty}.`} {!isMine && writtenBy && `Written by ${writtenBy}. `}Saved {formatDate(updatedAt)}
                </small>
                {isMine && teams.length > 0 && (
                    <label className="tm-share">
                        <span>Who can use it</span>
                        <select value={teamId ?? ""} disabled={busy} aria-label={`Who can use ${title}`} onChange={(e) => { const to = Number(e.target.value) || null; void run(() => api.shareQuestion(id, to)); }}>
                            <option value="">Only me</option>
                            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                    </label>
                )}
                {error !== null && <ErrorNote error={error} />}
            </div>
            {confirming
                ? (
                    <span className="iv-row">
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete it"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>
                        <small>{teamId ? "It goes for the whole team. " : ""}Interviews that already use it are not affected.</small>
                    </span>
                )
                : (
                    <span className="iv-row">
                        {missing.length === 0 && <Link className="iv-link" href={`/interviews/schedule?question=${id}`} aria-label={`Use ${title} in an interview`}>Use in an interview</Link>}
                        {canEdit && <Link className="iv-link" href={`${LIST}?edit=${id}`} aria-label={`Edit ${title}`}>Edit</Link>}
                        <Link className="iv-link" href={`${LIST}?copy=${id}`} aria-label={`Copy ${title}`}>Copy</Link>
                        {canEdit && <button type="button" className="iv-link" aria-label={`Delete ${title}`} onClick={() => setConfirming(true)}>Delete</button>}
                    </span>
                )}
        </li>
    );
}
