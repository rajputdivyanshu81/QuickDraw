"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ROUND_MINUTES, DEFAULT_ROUND_MINUTES, type RoundMinutes } from "@repo/common/interview";
import { PRACTICE_TRACKS } from "@/config/practice-tracks";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { interviewRoomPath } from "@/lib/interview-labels";
import type { Interview, Track } from "@/lib/interviews-api";
import { AI_EXPLANATION, Switch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";

type Mode = Interview["mode"];

const MODES: { id: Mode; name: string; about: string }[] = [
    { id: "solo", name: "Practise alone", about: "Pick a problem and work through it with hints when you are stuck. Score yourself, then read a model answer." },
    { id: "company", name: "Interview someone", about: "A private room for you and a candidate, with your own notes, guide and scorecard. Also for practising with a friend." },
];

const lldTrack = PRACTICE_TRACKS.find((t) => t.id === "lld")!;
/** Own questions share the menu with built-in ones, whose ids never hold a colon. */
const ownValue = (id: number) => `own:${id}`;

export function NewInterviewForm() {
    const router = useRouter();
    const api = useInterviewsApi();
    // From "Use in an interview" on My questions
    const wanted = useSearchParams().get("question");
    const [mode, setMode] = useState<Mode | null>(wanted ? "company" : null);
    const [track, setTrack] = useState(lldTrack);
    const [choice, setChoice] = useState(wanted ? `own:${wanted}` : lldTrack.problems[0]!.id);
    const [minutes, setMinutes] = useState<RoundMinutes>(DEFAULT_ROUND_MINUTES);
    const [aiEnabled, setAiEnabled] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const { data: own, error: ownError, reload } = useLoad(api.questions);

    const isLld = track.id === "lld";
    const builtIn = track.problems.find((p) => p.id === choice);
    const mine = isLld ? own?.questions.find((q) => ownValue(q.id) === choice) : undefined;
    const isReady = !!builtIn || (!!mine && mine.missing.length === 0);

    const pickMode = (next: Mode) => {
        setMode(next);
        if (next === "company" && minutes === 0) setMinutes(DEFAULT_ROUND_MINUTES);
    };

    const create = async (e: FormEvent) => {
        e.preventDefault();
        if (!mode || !isReady) return;
        setBusy(true);
        setError(null);
        try {
            const { interview } = await api.create({
                mode, track: track.label as Track, roundMinutes: minutes,
                aiEnabled: mode === "company" && aiEnabled,
                ...(mine ? { questionId: mine.id } : { problemId: choice }),
            });
            // Stay busy until the next page opens, so a second click cannot create another.
            router.push(mode === "solo" ? interviewRoomPath(interview.roomId) : `/interviews/${interview.roomId}`);
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <section aria-labelledby="iv-new-title">
            <h2 id="iv-new-title">Start a new one</h2>
            <form className="iv-form" onSubmit={create}>
                <fieldset className="iv-plain">
                    <legend className="iv-sr">What do you want to do?</legend>
                    <div className="iv-choice iv-modes">
                        {MODES.map(({ id, name, about }) => (
                            <label key={id}>
                                <input type="radio" name="mode" checked={mode === id} onChange={() => pickMode(id)} />
                                <span><b>{name}</b><small>{about}</small></span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                {mode && (
                    <>
                        <fieldset className="iv-plain">
                            <legend className="iv-label">Round</legend>
                            <div className="iv-choice iv-choice-row">
                                {PRACTICE_TRACKS.map((option) => (
                                    <label key={option.id}>
                                        <input
                                            type="radio"
                                            name="track"
                                            checked={track.id === option.id}
                                            disabled={option.status === "soon"}
                                            onChange={() => { setTrack(option); setChoice(option.problems[0]?.id ?? ""); }}
                                        />
                                        <span><b>{option.label}</b> {option.name}{option.status === "soon" && " (coming soon)"}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <div>
                            <label className="iv-label" htmlFor="iv-problem">Question</label>
                            <select
                                id="iv-problem"
                                className="iv-input"
                                aria-describedby="iv-problem-about"
                                value={choice}
                                onChange={(e) => setChoice(e.target.value)}
                            >
                                {isLld && !!own?.questions.length && (
                                    <optgroup label="My questions">
                                        {own.questions.map((q) => (
                                            <option key={q.id} value={ownValue(q.id)} disabled={q.missing.length > 0}>
                                                {q.question.title || "Untitled"}{q.missing.length > 0 ? " (draft)" : ` (${q.question.difficulty})`}
                                            </option>
                                        ))}
                                    </optgroup>
                                )}
                                <optgroup label="Built in">
                                    {track.problems.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.difficulty})</option>)}
                                </optgroup>
                            </select>
                            <p id="iv-problem-about" className="iv-hint">
                                {builtIn?.description ?? mine?.question.description}
                                {!builtIn && own && !mine && "This question was not found. Choose another one."}
                                {mine && mine.missing.length > 0 && ` This is still a draft. It needs ${mine.missing.join(" and ")}.`}
                            </p>
                            {isLld && (
                                <p className="iv-hint iv-row">
                                    <Link href="/interviews/questions?new=1">Write your own question</Link>
                                    {builtIn && <Link href={`/interviews/questions?copy=${builtIn.id}`}>Copy and edit this one</Link>}
                                    {mine && <Link href={`/interviews/questions?edit=${mine.id}`}>Edit this one</Link>}
                                </p>
                            )}
                            {isLld && ownError !== null && <ErrorNote error={ownError} onRetry={reload} returnTo="/interviews" />}
                        </div>

                        <fieldset className="iv-plain">
                            <legend className="iv-label">Length</legend>
                            <div className="iv-choice iv-choice-row">
                                {ROUND_MINUTES.filter((m) => m !== 0 || mode === "solo").map((m) => (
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

                        {mode === "company" && (
                            <Switch
                                label="AI interviewer"
                                description={`Leave this off if a person is running the interview. ${AI_EXPLANATION} You can change it later.`}
                                checked={aiEnabled}
                                onChange={setAiEnabled}
                            />
                        )}

                        {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
                        <button type="submit" className="qd-btn" disabled={busy || !isReady}>
                            {busy ? "Creating…" : mode === "solo" ? "Start practising" : "Create interview"}
                        </button>
                    </>
                )}
            </form>
        </section>
    );
}
