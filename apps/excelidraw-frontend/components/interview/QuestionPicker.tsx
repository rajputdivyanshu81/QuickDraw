"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { PRACTICE_TRACKS, type PracticeTrack } from "@/config/practice-tracks";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import type { QuestionChoice, SavedQuestion, Track } from "@/lib/interviews-api";
import { ProblemOptions } from "../ProblemOptions";
import { ErrorNote } from "./ErrorNote";

const lldTrack = PRACTICE_TRACKS.find((t) => t.id === "lld")!;
/** Own questions share the menu with built-in ones, whose ids never hold a colon. */
const ownValue = (id: number | string) => `own:${id}`;

/** Their own first, then those of each team */
export function byTeam(questions: SavedQuestion[]): [string, SavedQuestion[]][] {
    const groups = new Map<number, [string, SavedQuestion[]]>([[0, ["My questions", []]]]);
    for (const q of questions) {
        const key = q.teamId ?? 0;
        if (!groups.has(key)) groups.set(key, [`Questions of ${q.teamName ?? "a team"}`, []]);
        groups.get(key)![1].push(q);
    }
    return [...groups.values()].filter(([, all]) => all.length);
}

const firstOf = (track: PracticeTrack): QuestionChoice => ({ track: track.label as Track, problemId: track.problems[0]?.id });
export const FIRST_QUESTION = firstOf(lldTrack);

/** From a link such as "Use in an interview" */
export const ownQuestion = (id: string | null): QuestionChoice | null => (Number(id) > 0 ? { track: "LLD", questionId: Number(id) } : null);

/** From "Plan it for another candidate" */
export const builtInQuestion = (track: string | null, problemId: string | null): QuestionChoice | null =>
    (track && problemId && PRACTICE_TRACKS.some((t) => t.label === track && t.problems.some((p) => p.id === problemId)) ? { track: track as Track, problemId } : null);

/** What is chosen, and whether it can be used. null is "none", which only some forms offer. */
export function useQuestionPicker(initial: QuestionChoice | null) {
    const api = useInterviewsApi();
    const [choice, setChoice] = useState(initial);
    const { data: own, error: ownError, reload } = useLoad(api.questions);

    const track = PRACTICE_TRACKS.find((t) => t.label === choice?.track);
    const builtIn = track?.problems.find((p) => p.id === choice?.problemId);
    const mine = own?.questions.find((q) => q.id === choice?.questionId);
    return { choice, setChoice, own, ownError, reload, track, builtIn, mine, isReady: !choice || !!builtIn || mine?.missing.length === 0 };
}
export type QuestionPickerState = ReturnType<typeof useQuestionPicker>;

/** A round and one of its questions, built in or written by this person. */
export function QuestionPicker({ picker, none, returnTo = "/interviews" }: {
    picker: QuestionPickerState;
    /** Adds a choice without a question, with this name. */
    none?: { name: string; about: string };
    returnTo?: string;
}) {
    const id = useId();
    const { choice, setChoice, own, ownError, reload, track, builtIn, mine } = picker;
    const isLld = track?.id === "lld";

    return (
        <div className="iv-picker">
            <fieldset className="iv-plain">
                <legend className="iv-label">Round</legend>
                <div className="iv-choice iv-choice-row">
                    {none && (
                        <label>
                            <input type="radio" name={`${id}-track`} checked={!choice} onChange={() => setChoice(null)} />
                            <span><b>{none.name}</b></span>
                        </label>
                    )}
                    {PRACTICE_TRACKS.map((option) => (
                        <label key={option.id}>
                            <input
                                type="radio"
                                name={`${id}-track`}
                                checked={track?.id === option.id}
                                disabled={option.status === "soon"}
                                onChange={() => setChoice(firstOf(option))}
                            />
                            <span><b>{option.label}</b> {option.name}{option.status === "soon" && " (coming soon)"}</span>
                        </label>
                    ))}
                </div>
                {none && !choice && <p className="iv-hint">{none.about}</p>}
            </fieldset>

            {track && choice && (
                <div>
                    <label className="iv-label" htmlFor={`${id}-question`}>Question</label>
                    <select
                        id={`${id}-question`}
                        className="iv-input"
                        aria-describedby={`${id}-about`}
                        value={choice.questionId === undefined ? choice.problemId : ownValue(choice.questionId)}
                        onChange={(e) => {
                            const [, ownId] = e.target.value.split(":");
                            setChoice({ track: choice.track, ...(ownId ? { questionId: Number(ownId) } : { problemId: e.target.value }) });
                        }}
                    >
                        {/* Without this the menu would show another question than the one that is chosen */}
                        {choice.questionId !== undefined && !mine && <option value={ownValue(choice.questionId)}>{own ? "Question not found" : "Your question"}</option>}
                        {isLld && own && byTeam(own.questions).map(([group, questions]) => (
                            <optgroup key={group} label={group}>
                                {questions.map((q) => (
                                    <option key={q.id} value={ownValue(q.id)} disabled={q.missing.length > 0}>
                                        {q.question.title || "Untitled"}{q.missing.length > 0 ? " (draft)" : ` (${q.question.difficulty})`}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                        <ProblemOptions problems={track.problems} />
                    </select>
                    <p id={`${id}-about`} className="iv-hint">
                        {builtIn?.description ?? mine?.question.description}
                        {!builtIn && own && !mine && "This question was not found. Choose another one."}
                        {mine && mine.missing.length > 0 && ` This is still a draft. It needs ${mine.missing.join(" and ")}.`}
                    </p>
                    {isLld && (
                        <p className="iv-hint iv-row">
                            <Link href="/interviews/questions?new=1">Write your own question</Link>
                            {builtIn && <Link href={`/interviews/questions?copy=${builtIn.id}`}>Copy and edit this one</Link>}
                            {mine && mine.canEdit !== false && <Link href={`/interviews/questions?edit=${mine.id}`}>Edit this one</Link>}
                        </p>
                    )}
                    {isLld && ownError !== null && <ErrorNote error={ownError} onRetry={reload} returnTo={returnTo} />}
                </div>
            )}
        </div>
    );
}
