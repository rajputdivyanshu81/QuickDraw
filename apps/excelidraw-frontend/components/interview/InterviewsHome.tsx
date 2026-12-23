"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { DEFAULT_ROUND_MINUTES } from "@repo/common/interview";
import { useInterviewsApi, useLoad, useNow, useRefresh, useUpcoming, writeCache } from "@/hooks/useInterviews";
import { interviewRoomPath, interviewTitle, parseRoomLink } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import { isJoinable, nextUp, phaseOf, refreshPage, startsIn, whenLabel, type Page } from "@/lib/schedule";
import { ErrorNote } from "./ErrorNote";
import { EarlierList } from "./InterviewList";
import { UpcomingList, isWaiting } from "./InterviewRow";
import { WeekStrip } from "./WeekStrip";

export function InterviewsHome() {
    const api = useInterviewsApi();
    const now = useNow();
    const upcoming = useUpcoming();
    const earlier = useLoad<Page<Interview>>(api.list);
    const { data: hasEarlier, setData, reload } = earlier;
    // Only the first page is asked for again. The older ones someone opened stay.
    useRefresh(useCallback(async () => {
        if (!hasEarlier) return reload();
        try {
            const fresh = await api.list();
            setData((shown) => refreshPage(shown, fresh));
        } catch { /* the next one may work, and the list on screen is still useful */ }
    }, [api, hasEarlier, reload, setData]), 30_000);

    const waiting = now === null ? undefined : upcoming.interviews?.filter(isWaiting(now));
    const loadFailed = upcoming.error !== null && !upcoming.interviews;
    const next = now !== null && waiting ? nextUp(waiting.filter((i) => !i.cancelledAt), now) : undefined;

    return (
        <>
            <div className="iv-hero">
                <div>
                    {next && now !== null
                        ? <Next interview={next} now={now} />
                        : waiting
                            ? (
                                <>
                                    <h1>Nothing booked yet</h1>
                                    <p className="iv-lead">Plan an interview, or open a room right now. Interviews you are invited to show up here too.</p>
                                </>
                            )
                            : (
                                <>
                                    <h1>Interviews</h1>
                                    {!loadFailed && <p role="status" className="iv-lead">Loading your interviews…</p>}
                                </>
                            )}
                    <Start next={next} />
                </div>
                <JoinByLink />
            </div>

            {now !== null && <WeekStrip interviews={[...(upcoming.interviews ?? []), ...(earlier.data?.interviews ?? [])]} now={now} />}

            <section aria-labelledby="iv-upcoming-title" className="iv-section">
                <h2 id="iv-upcoming-title">Coming up</h2>
                {upcoming.error !== null && <ErrorNote error={upcoming.error} onRetry={upcoming.reload} returnTo="/interviews" />}
                {!waiting && !loadFailed && <p role="status" className="iv-empty">Loading…</p>}
                {waiting?.length === 0 && <p className="iv-empty">No interviews ahead.</p>}
                {waiting && now !== null && <UpcomingList interviews={waiting} now={now} upcoming={upcoming} />}
            </section>

            <EarlierList title="Earlier" list={earlier} hidden={waiting} empty="Finished interviews and practice show up here." />
        </>
    );
}

function Next({ interview, now }: { interview: Interview; now: number }) {
    const phase = phaseOf(interview, now);
    const { startsAt } = interview;
    return (
        <>
            <p className="iv-hero-when">
                {phase === "running" ? "In progress now" : phase === "late" ? "Not started yet" : isJoinable(phase) ? "Your room is open" : `Next, ${startsIn(Date.parse(startsAt!), now)}`}
            </p>
            <h1>{interviewTitle(interview)}</h1>
            {startsAt && <p className="iv-lead">{whenLabel(startsAt, now)}, {interview.roundMinutes} minutes</p>}
        </>
    );
}

function Start({ next }: { next: Interview | undefined }) {
    const api = useInterviewsApi();
    const router = useRouter();
    const { userId } = useAuth();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const start = async () => {
        setBusy(true);
        setError(null);
        try {
            const { interview } = await api.create({
                mode: "company", roundMinutes: DEFAULT_ROUND_MINUTES, aiEnabled: false,
                schedule: { title: "Instant interview", startsAt: null, candidateEmail: null, candidateNotes: null },
            });
            writeCache(`interview:${interview.roomId}:${userId}`, interview);
            // Stay busy until the room opens, so a second click cannot create another.
            router.push(interviewRoomPath(interview.roomId));
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <>
            <div className="iv-row iv-hero-actions">
                {next && <Link href={interviewRoomPath(next.roomId)} className="qd-btn">Join the room</Link>}
                <button type="button" className={`qd-btn ${next ? "qd-btn-quiet" : ""}`} disabled={busy} onClick={start}>{busy ? "Opening…" : "Start a room now"}</button>
                <Link href="/interviews/schedule" className="qd-btn qd-btn-quiet">Schedule</Link>
            </div>
            {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
        </>
    );
}

function JoinByLink() {
    const router = useRouter();
    const [text, setText] = useState("");
    const [problem, setProblem] = useState<string | null>(null);

    const join = (e: FormEvent) => {
        e.preventDefault();
        const link = parseRoomLink(text, window.location.origin);
        if ("problem" in link) return setProblem(link.problem);
        // The invite page reads the token from the address as it opens, so this one is a full load
        if (link.invite) window.location.assign(link.path);
        else router.push(link.path);
    };

    return (
        <form onSubmit={join} className="iv-join">
            <label className="iv-label" htmlFor="iv-join-link">Have a link?</label>
            <div>
                <input
                    id="iv-join-link"
                    className="iv-input"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Paste a room or invite link"
                    aria-invalid={!!problem}
                    aria-describedby={problem ? "iv-join-problem" : undefined}
                    value={text}
                    onChange={(e) => { setText(e.target.value); setProblem(null); }}
                />
                <button type="submit" className="qd-btn qd-btn-quiet">Join</button>
            </div>
            {problem && <p id="iv-join-problem" role="alert" className="iv-alert">{problem}</p>}
        </form>
    );
}
