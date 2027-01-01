"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { ExternalLink, X } from "lucide-react";
import { useInterviewsApi, useLoad, type InterviewStatus } from "@/hooks/useInterviews";
import type { LiveStage } from "@/hooks/useInterviewStage";
import { hasQuestion, problemTitle } from "@/lib/interview-labels";
import { noteStamp } from "@/lib/interview-stages";
import { canControl, type AiReview, type HumanReview, type InterviewDetails, type LiveInterview } from "@/lib/interviews-api";
import { PROBLEMS_OF } from "@/lib/room-screen";
import { AiReviewRequest } from "./AiReviewRequest";
import { AiSwitch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";
import { FollowUpControl } from "./FollowUps";
import { InterviewerGuide, OwnQuestionGuide } from "./InterviewerGuide";
import { NotesEditor, usePrivateNotes } from "./NotesEditor";
import { People } from "./People";
import { PracticeCoach } from "./PracticeCoach";
import { QuestionChooser } from "./QuestionChooser";
import { ScorecardForm } from "./ScorecardForm";
import "./interview.css";

interface InterviewerPanelProps {
    roomId: string;
    /** From useInterviewStatus. The room already loads it, so the panel does not ask again. */
    status: InterviewStatus;
    live: LiveStage | null;
    open: boolean;
    onClose: () => void;
    /** The class diagram as text. Leave out both this and codeText to hide "Get AI feedback". */
    diagramText?: string;
    /** The candidate's code. */
    codeText?: string;
}

export const panelTitle = (mode: "company" | "solo") => (mode === "solo" ? "Practice tools" : "Interviewer tools");

/**
 * Tools for the person running the interview, inside the room. Candidates, guests and
 * ordinary rooms get nothing. The server also refuses their requests.
 */
export function InterviewerPanel(props: InterviewerPanelProps) {
    const { userId } = useAuth();
    const { details, refresh, patch } = props.status;
    // While the tools are in their own window there is no second copy here, so notes have one place to be typed.
    const [detached, setDetached] = useState(false);
    useEffect(() => { if (props.open) setDetached(false); }, [props.open]);

    if (!userId || !details || !canControl(details.interview.role)) return null;

    const { open } = props;
    const isCompany = details.interview.mode === "company";
    const title = panelTitle(details.interview.mode);
    const close = () => {
        props.onClose();
        // The clicked button is about to disappear, so move focus to the one that opens the panel.
        document.getElementById("iv-panel-toggle")?.focus();
    };

    const popOut = () => {
        // Kept small enough to sit beside a video call
        const own = window.open(`/interviews/${props.roomId}/console`, `qd-console-${props.roomId}`, "popup,width=560,height=900");
        if (!own) return; // the browser blocked it, so the panel stays
        own.focus();
        setDetached(true);
        close();
    };

    return (
        // The board listens on window for Ctrl+Z, Delete and Space. Without this,
        // undoing a word in the notes would also undo the candidate's drawing.
        // Hidden rather than removed, so closing the panel keeps unsaved work.
        <aside id="iv-panel" className="rm-panel iv iv-room" aria-labelledby="iv-panel-title" hidden={!open} onKeyDown={(e) => e.stopPropagation()}>
            <header className="rm-panel-head">
                <h2 id="iv-panel-title" className="rm-title">{title}</h2>
                <span className="flex">
                    {isCompany && (
                        <button type="button" className="rm-icon px-2" onClick={popOut} title="Keeps your notes off the screen you share">
                            <ExternalLink aria-hidden="true" /> Own window
                        </button>
                    )}
                    <button type="button" className="rm-icon" aria-label={`Close ${title.toLowerCase()}`} title="Close" onClick={close}><X aria-hidden="true" /></button>
                </span>
            </header>
            <div className="iv-panel-body">
                {isCompany && <p className="iv-hint px-4 pt-3">Only interviewers see these tools. The candidate does not.</p>}
                {!detached && <Tools {...props} userId={userId} details={details} refresh={refresh} patch={patch} />}
            </div>
        </aside>
    );
}

/** What the AI interviewer asks about: the chosen question, or the problem that an interviewer shows. */
function problemOf(interview: LiveInterview): string | null {
    if (hasQuestion(interview)) return problemTitle(interview);
    const { shownProblem: shown } = interview;
    return shown ? PROBLEMS_OF[shown.screen].find((p) => p.id === shown.problemId)?.title ?? shown.problemId : null;
}

/** Mounted only once the server has said this person runs the interview. */
export function Tools({ roomId, live, diagramText, codeText, userId, details, refresh, patch, ownWindow = false }: Pick<InterviewerPanelProps, "roomId" | "live" | "diagramText" | "codeText"> & {
    userId: string;
    details: InterviewDetails;
    refresh: InterviewStatus["refresh"];
    patch: InterviewStatus["patch"];
    /** In the interviewer's own window, and not in the room. */
    ownWindow?: boolean;
}) {
    const api = useInterviewsApi();
    const { interview, reviews, members = [], scoreFirst } = details;
    const isCompany = interview.mode === "company";
    // The socket tells these first
    const { startedAt, endedAt } = live ?? interview;
    const finished = !!endedAt;
    // The server keeps the answer from someone practising until they finish
    const mayReadGuide = isCompany || finished;
    // Changes with the question, so that the guide always belongs to it
    const questionKey = hasQuestion(interview) && `${interview.track} ${interview.problemId} ${interview.question?.title ?? ""}`;
    const loadGuide = useCallback(async () => (mayReadGuide && questionKey ? api.guide(roomId) : null), [api, mayReadGuide, questionKey, roomId]);
    const { data: guides, error: guideError, reload: reloadGuide } = useLoad(loadGuide);
    const { guide = null, ownGuide = null } = guides ?? {};
    const notes = usePrivateNotes(roomId, userId, isCompany);
    const stamp = () => (live ? noteStamp(live, interview.track, Date.now()) : "");
    const canAskAi = interview.track === "LLD" && (diagramText !== undefined || codeText !== undefined);

    const answer = (
        <>
            {guide && (
                <InterviewerGuide
                    guide={guide}
                    practice={!isCompany}
                    onAsked={isCompany && notes.notes ? (question) => notes.notes?.addLine(`${stamp()}Asked: ${question}`) : undefined}
                />
            )}
            {ownGuide && <OwnQuestionGuide guide={ownGuide} practice={!isCompany} />}
            {guideError !== null && (
                <section className="iv-panel-section" aria-label={isCompany ? "Interviewer guide" : "Model answer"}>
                    <h3>{isCompany ? "Interviewer guide" : "Model answer"}</h3>
                    <ErrorNote error={guideError} onRetry={reloadGuide} />
                </section>
            )}
        </>
    );
    const scorecard = (
        <ScorecardForm
            roomId={roomId}
            userId={userId}
            track={interview.track}
            practice={!isCompany}
            saved={reviews.find((r): r is HumanReview => r.author === "HUMAN" && r.authorId === userId)}
            rubric={guide?.rubric}
            onSaved={refresh}
        />
    );
    const followUps = (
        <FollowUpControl
            roomId={roomId}
            interview={interview}
            // Knowing it in advance would spoil the practice
            next={isCompany ? (guide ?? ownGuide)?.followUps[interview.revealedHints] : undefined}
            onRevealed={patch}
            refresh={refresh}
        />
    );
    const aiReview = canAskAi && (
        <AiReviewRequest
            roomId={roomId}
            diagramText={diagramText}
            codeText={codeText}
            solo={!isCompany}
            saved={reviews.filter((r): r is AiReview => r.author === "AI").at(-1)}
            onCreated={refresh}
        />
    );

    if (!isCompany) {
        return finished
            ? <>{scorecard}{answer}{aiReview}</>
            : <><PracticeCoach roomId={roomId} interview={interview} stage={(live ?? interview).stage as LiveStage["stage"]} onClues={(clues) => patch({ clues })} />{followUps}{aiReview}</>;
    }
    const onChosen = (saved: LiveInterview) => {
        const question: Partial<LiveInterview> = { ...saved };
        // The room takes these as a press of the switch
        delete question.aiEnabled;
        delete question.aiPaused;
        patch(question);
    };
    return (
        <>
            <div className="iv-panel-group">
                <section className="iv-panel-section" aria-label="AI interviewer">
                    <AiSwitch
                        roomId={roomId}
                        interview={{ ...interview, startedAt, endedAt }}
                        problem={problemOf(interview)}
                        place={ownWindow ? "window" : "room"}
                        onChange={patch}
                        onFailed={refresh}
                    />
                </section>
                {!startedAt && !interview.cancelledAt && <QuestionChooser roomId={roomId} interview={interview} onChosen={onChosen} onFailed={refresh} />}
                <NotesEditor notes={notes} stamp={stamp} />
                {followUps}
                {answer}
            </div>
            <div className="iv-panel-group">
                {scorecard}
                {scoreFirst && <p className="iv-panel-section iv-hint">You see what the other interviewers wrote after you save your own scorecard.</p>}
                {aiReview}
                <section className="iv-panel-section" aria-labelledby="iv-people-title">
                    <h3 id="iv-people-title">People</h3>
                    <People roomId={roomId} role={interview.role} members={members} onRemoved={refresh} />
                </section>
            </div>
        </>
    );
}
