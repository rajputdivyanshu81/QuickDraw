"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi, useNow, useUpcoming } from "@/hooks/useInterviews";
import { interviewTitle } from "@/lib/interview-labels";
import { canControl, type Interview, type LiveInterview } from "@/lib/interviews-api";
import { defaultWhen, readSchedule, whenLabel } from "@/lib/schedule";
import { idFrom } from "@/lib/teams";
import { RoundPicker, useRoundPicker } from "@/components/team/RoundPicker";
import { AI_EXPLANATION, NoKey, Switch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";
import { UpcomingList, isWaiting } from "./InterviewRow";
import { INVITE_HOURS, InviteLink, readyInvite, type ReadyInvite } from "./InviteLink";
import { InviteManager } from "./InviteManager";
import { QuestionPicker, builtInQuestion, ownQuestion, useQuestionPicker } from "./QuestionPicker";
import { EMPTY_FORM, ScheduleFields } from "./ScheduleFields";
import { SendInvitation, canSend } from "./SendInvitation";

export function ScheduleInterview() {
    const now = useNow();
    const upcoming = useUpcoming();
    const [booked, setBooked] = useState<LiveInterview | null>(null);
    const { reload } = upcoming;
    const onBooked = useCallback((interview: LiveInterview) => { setBooked(interview); void reload(); }, [reload]);

    // The list has what was changed since, so the invitation always tells the current plan
    const latest = booked && upcoming.interviews?.find((i) => i.roomId === booked.roomId);
    const isCancelled = !!latest?.cancelledAt;
    useEffect(() => { if (isCancelled) setBooked(null); }, [isCancelled]);

    const mine = now === null ? undefined : upcoming.interviews?.filter((i) => canControl(i.role)).filter(isWaiting(now));

    return (
        <>
            <h1>Schedule an interview</h1>
            <div className="iv-columns iv-columns-even">
                {booked ? <Booked interview={latest ?? booked} onSent={reload} onAnother={() => setBooked(null)} /> : <BookForm onBooked={onBooked} />}
                <section aria-labelledby="iv-booked-title">
                    <h2 id="iv-booked-title">Booked</h2>
                    {upcoming.error !== null && <ErrorNote error={upcoming.error} onRetry={upcoming.reload} returnTo="/interviews/schedule" />}
                    {!mine && upcoming.error === null && <p role="status" className="iv-empty">Loading…</p>}
                    {mine?.length === 0 && <p className="iv-empty">Nothing booked yet.</p>}
                    {mine && now !== null && <UpcomingList interviews={mine} now={now} upcoming={upcoming} />}
                </section>
            </div>
        </>
    );
}

function BookForm({ onBooked }: { onBooked: (interview: LiveInterview) => void }) {
    const api = useInterviewsApi();
    // From "Use in an interview" on My questions
    const params = useSearchParams();
    const picker = useQuestionPicker(ownQuestion(params.get("question")) ?? builtInQuestion(params.get("track"), params.get("problem")));
    // From "Plan a round" on the page of a candidate
    const who = useRoundPicker(idFrom(params.get("team")), idFrom(params.get("candidate")));
    const [form, setForm] = useState(EMPTY_FORM);
    const [aiEnabled, setAiEnabled] = useState(false);
    const { active: aiKey } = useAiSettings();
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);

    // In the browser, because the server has another clock and time zone
    useEffect(() => setForm((current) => (current.when.date || current.when.time ? current : { ...current, when: defaultWhen(Date.now()) })), []);

    const book = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        // A wrong address may be left in the field that a team hides
        const read = readSchedule(who.teamId ? { ...form, email: "" } : form, Date.now());
        setProblem("problem" in read ? read.problem : null);
        if ("problem" in read || !picker.isReady || !who.isReady) return;
        setBusy(true);
        try {
            const { interview } = await api.create({ mode: "company", schedule: read.schedule, team: who.round, roundMinutes: form.minutes, aiEnabled, ...picker.choice });
            onBooked(interview);
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <section aria-labelledby="iv-book-title">
            <h2 id="iv-book-title">New interview</h2>
            <form className="iv-form" onSubmit={book}>
                <RoundPicker picker={who} />
                <ScheduleFields hasCandidate={!!who.teamId} form={form} onChange={(change) => setForm((current) => ({ ...current, ...change }))} />
                <QuestionPicker picker={picker} none={{ name: "Choose later", about: "You choose it in the room, before you start." }} returnTo="/interviews/schedule" />
                <div>
                    <Switch
                        label="AI interviewer"
                        description={`${AI_EXPLANATION} Leave it off if you ask the questions yourself. You can change it later.`}
                        checked={aiEnabled}
                        onChange={setAiEnabled}
                    />
                    {aiEnabled && !aiKey && <p role="status" className="iv-hint"><NoKey /></p>}
                </div>
                {problem && <p role="alert" className="iv-alert">{problem}</p>}
                {error !== null && <ErrorNote error={error} returnTo="/interviews/schedule" />}
                <button type="submit" className="qd-btn" disabled={busy || !picker.isReady || !who.isReady}>{busy ? "Booking…" : "Book interview"}</button>
            </form>
        </section>
    );
}

/** The interview exists from here on. If its link fails, only the link is asked for again. */
function Booked({ interview, onSent, onAnother }: { interview: Interview; onSent: () => unknown; onAnother: () => void }) {
    const api = useInterviewsApi();
    const { roomId, startsAt } = interview;
    const [invite, setInvite] = useState<ReadyInvite | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [inviting, setInviting] = useState(false);
    const heading = useRef<HTMLHeadingElement>(null);
    const asked = useRef(false);

    const makeInvite = useCallback(async () => {
        setError(null);
        try {
            setInvite(readyInvite(await api.createInvite(roomId, { role: "CANDIDATE", expiresInHours: INVITE_HOURS })));
        } catch (e) {
            setError(e);
        }
    }, [api, roomId]);

    useEffect(() => {
        // The form that had the focus is gone
        heading.current?.focus();
        if (asked.current) return; // React runs effects twice in development, and each link works
        asked.current = true;
        void makeInvite();
    }, [makeInvite]);

    return (
        <section aria-labelledby="iv-ready-title">
            <h2 id="iv-ready-title" ref={heading} tabIndex={-1}>{interviewTitle(interview)} is booked</h2>
            <p className="iv-lead">{startsAt ? `${whenLabel(startsAt, Date.now())}, ${interview.roundMinutes} minutes. ` : ""}Now send the invitation to your candidate.</p>
            <SendInvitation interview={interview} onSent={onSent} />
            {canSend(interview) && <p className="iv-lead iv-again">{interview.invitedAt ? "Another link, in case the email does not arrive:" : "Or send it yourself:"}</p>}
            {!invite && error === null && <p role="status" className="iv-empty">Making the invite link…</p>}
            {error !== null && (
                <>
                    <ErrorNote error={error} returnTo={`/interviews/${roomId}`} />
                    <button type="button" className="qd-btn qd-btn-small iv-again" onClick={makeInvite}>Make the invite link</button>
                </>
            )}
            {invite && <InviteLink invite={invite} interview={interview} />}
            <div className="iv-row iv-again">
                <button type="button" className="qd-btn" onClick={onAnother}>Book another interview</button>
                <Link href={`/interviews/${roomId}`} className="iv-link">Open its page</Link>
                {!inviting && <button type="button" className="iv-link" onClick={() => setInviting(true)}>Invite another interviewer</button>}
            </div>
            {inviting && <div className="iv-again"><InviteManager roomId={String(roomId)} interview={interview} firstRole="INTERVIEWER" /></div>}
        </section>
    );
}
