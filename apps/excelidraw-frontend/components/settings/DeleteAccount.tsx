"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";
import { DELETE_WORD, type AccountCounts, type AccountSummary } from "@repo/common/account";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { clearBrowser, tellDrawingServer } from "@/lib/account";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What will be gone. Empty parts are left out. */
function goes(c: AccountCounts): string[] {
    return [
        c.boards && `${count(c.boards, "board")}, for everyone who uses ${c.boards === 1 ? "it" : "them"}`,
        c.interviews && `${count(c.interviews, "interview")} that you made, with the work and scores of the candidates`,
        c.planned && `${c.planned} of those ${c.planned === 1 ? "is" : "are"} still to come. We cancel ${c.planned === 1 ? "it" : "them"} first, and email the candidates who got an invitation from us`,
        c.recordings && count(c.recordings, "call recording"),
        c.practiceRounds && count(c.practiceRounds, "practice round"),
        (c.problems || c.submissions) && `Practice: ${count(c.problems, "problem")} and ${count(c.submissions, "submission")}`,
        c.questions && `${count(c.questions, "question")} that you wrote`,
        c.ownTeams && `${count(c.ownTeams, "team")} where you are alone${c.candidates ? `, with ${count(c.candidates, "candidate")}` : ""}`,
        c.messages && count(c.messages, "chat message")
    ].filter((text): text is string => !!text);
}

export function DeleteAccount() {
    const api = useInterviewsApi();
    const { getToken, userId } = useAuth();
    const { signOut } = useClerk();
    const [summary, setSummary] = useState<AccountSummary | null>(null);
    const [open, setOpen] = useState(false);
    const [word, setWord] = useState("");
    const [busy, setBusy] = useState(false);
    const [left, setLeft] = useState(0);
    const [error, setError] = useState<unknown>(null);
    const [done, setDone] = useState(false);
    /** Candidates that got no email from us, over all requests */
    const [notTold, setNotTold] = useState<string[]>([]);
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => { if (done) heading.current?.focus(); }, [done]);

    const show = async () => {
        setOpen(true);
        setError(null);
        try {
            setSummary(await api.account());
        } catch (e) {
            setError(e);
        }
    };

    const close = () => {
        setOpen(false);
        setSummary(null);
        setWord("");
        setError(null);
    };

    const leave = () => signOut({ redirectUrl: "/" }).catch(() => window.location.assign("/"));

    const remove = async () => {
        if (busy || !userId) return;
        setBusy(true);
        setError(null);
        try {
            for (;;) {
                // Taken before, because afterwards nobody gets one
                const token = await getToken().catch(() => null);
                const result = await api.deleteAccount();
                setNotTold((all) => [...new Set([...all, ...result.notTold])]);
                if (result.state === "working") {
                    setLeft(result.left);
                    continue;
                }
                clearBrowser(userId);
                await tellDrawingServer(token);
                setDone(true);
                return;
            }
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (word === DELETE_WORD) void remove();
    };

    if (done) {
        return (
            <section className="iv-section" aria-labelledby="delete-title">
                <h2 id="delete-title" ref={heading} tabIndex={-1}>Your account is deleted</h2>
                {notTold.length > 0 && (
                    <div className="iv-confirm">
                        <p>These candidates had a planned interview and got no email from us. Please tell them that it is cancelled:</p>
                        <ul className="iv-list">{notTold.map((email) => <li key={email}><span>{email}</span></li>)}</ul>
                    </div>
                )}
                <div className="iv-row iv-again"><button type="button" className="qd-btn" onClick={leave}>Leave QuickDraw</button></div>
            </section>
        );
    }

    const list = summary?.started === false ? goes(summary.counts) : [];
    return (
        <section className="iv-section" aria-labelledby="delete-title">
            <h2 id="delete-title">Delete my account</h2>
            <p className="iv-lead">This deletes your account and what you made in QuickDraw. You cannot undo it.</p>
            {!open && <div className="iv-row iv-again"><button type="button" className="qd-btn qd-btn-quiet" onClick={show}>Delete my account…</button></div>}
            {open && !summary && error === null && <p role="status" className="iv-status">Looking at what you have…</p>}
            {summary && (
                <form className="iv-form" onSubmit={submit}>
                    {summary.started
                        ? <p>Your data is already deleted, but your login is not yet. Finish it here.</p>
                        : (
                            <>
                                <div>
                                    <h3>This is deleted</h3>
                                    <ul className="iv-list">
                                        {list.map((text) => <li key={text}><span>{text}</span></li>)}
                                        <li><span>Your login and your name</span></li>
                                    </ul>
                                </div>
                                <div>
                                    <h3>This stays, without your name</h3>
                                    <ul className="iv-list">
                                        {summary.counts.candidateIn > 0 && (
                                            <li><span>
                                                {count(summary.counts.candidateIn, "interview")} where you were the candidate. The interviewer keeps the work and the scores,
                                                and we delete the recordings.
                                            </span></li>
                                        )}
                                        {summary.counts.teams > 0 && (
                                            <li><span>
                                                The rounds, scores and questions of your {summary.counts.teams === 1 ? "team" : "teams"}. An admin there takes them over.
                                            </span></li>
                                        )}
                                        <li><span>What you drew on boards of other people, and scorecards you wrote in their interviews</span></li>
                                    </ul>
                                </div>
                            </>
                        )}
                    <div>
                        <label className="iv-label" htmlFor="delete-word">Type {DELETE_WORD} to confirm</label>
                        <input
                            id="delete-word"
                            className="iv-input"
                            autoComplete="off"
                            autoFocus
                            spellCheck={false}
                            value={word}
                            disabled={busy}
                            onChange={(e) => setWord(e.target.value)}
                        />
                    </div>
                    <div className="iv-row">
                        <button type="submit" className="qd-btn" disabled={busy || word !== DELETE_WORD}>
                            {busy ? "Deleting…" : summary.started ? "Finish the deletion" : "Delete everything"}
                        </button>
                        {!busy && <button type="button" className="iv-link" onClick={close}>{summary.started || error !== null ? "Close" : "Keep my account"}</button>}
                    </div>
                    <p role="status" className="iv-status">
                        {busy && (left ? `${count(left, "board or interview", "boards and interviews")} left. Keep this page open.` : "This can take a minute. Keep this page open.")}
                    </p>
                </form>
            )}
            {error !== null && <ErrorNote error={error} onRetry={summary ? remove : show} returnTo="/settings" />}
        </section>
    );
}
