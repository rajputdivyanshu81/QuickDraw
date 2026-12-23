"use client";

import { useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { X } from "lucide-react";
import { useInterviewsApi, useLoad, type InterviewStatus } from "@/hooks/useInterviews";
import { canControl, type AiReview, type HumanReview, type InterviewDetails } from "@/lib/interviews-api";
import { AiReviewRequest } from "./AiReviewRequest";
import { AiSwitch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";
import { FollowUpControl } from "./FollowUps";
import { InterviewerGuide } from "./InterviewerGuide";
import { NotesEditor } from "./NotesEditor";
import { ScorecardForm } from "./ScorecardForm";
import "./interview.css";

interface InterviewerPanelProps {
    roomId: string;
    /** From useInterviewStatus. The room already loads it, so the panel does not ask again. */
    status: InterviewStatus;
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

    if (!userId || !details || !canControl(details.interview.role)) return null;

    const { open } = props;
    const title = panelTitle(details.interview.mode);
    const close = () => {
        props.onClose();
        // The clicked button is about to disappear, so move focus to the one that opens the panel.
        document.getElementById("iv-panel-toggle")?.focus();
    };

    return (
        // The board listens on window for Ctrl+Z, Delete and Space. Without this,
        // undoing a word in the notes would also undo the candidate's drawing.
        <div className="iv iv-room" onKeyDown={(e) => e.stopPropagation()}>
            {/* Hidden rather than removed, so closing the panel keeps unsaved work. */}
            <aside id="iv-panel" className="iv-panel" aria-labelledby="iv-panel-title" hidden={!open}>
                <header className="iv-panel-head">
                    <h2 id="iv-panel-title">{title}</h2>
                    <button type="button" className="iv-icon-btn" aria-label={`Close ${title.toLowerCase()}`} onClick={close}>
                        <X size={20} aria-hidden="true" />
                    </button>
                </header>
                <div className="iv-panel-body">
                    <Tools {...props} userId={userId} details={details} refresh={refresh} patch={patch} />
                </div>
            </aside>
        </div>
    );
}

/** Mounted only once the server has said this person runs the interview. */
function Tools({ roomId, diagramText, codeText, userId, details, refresh, patch }: Pick<InterviewerPanelProps, "roomId" | "diagramText" | "codeText"> & {
    userId: string;
    details: InterviewDetails;
    refresh: InterviewStatus["refresh"];
    patch: InterviewStatus["patch"];
}) {
    const api = useInterviewsApi();
    const { interview, reviews } = details;
    // Solo practice has no guide, private notes or scorecard.
    const isCompany = interview.mode === "company";
    const loadGuide = useCallback(
        async () => (isCompany ? (await api.guide(roomId)).guide : null),
        [api, isCompany, roomId]
    );
    const { data: guide, error: guideError, reload: reloadGuide } = useLoad(loadGuide);
    const canAskAi = interview.track === "LLD" && (diagramText !== undefined || codeText !== undefined);

    return (
        <>
            {guide && <InterviewerGuide guide={guide} />}
            {guideError !== null && (
                <section className="iv-panel-section" aria-label="Interviewer guide">
                    <h3>Interviewer guide</h3>
                    <ErrorNote error={guideError} onRetry={reloadGuide} />
                </section>
            )}
            <FollowUpControl
                roomId={roomId}
                interview={interview}
                next={guide?.followUps[interview.revealedHints]}
                onRevealed={patch}
                refresh={refresh}
            />
            {isCompany && (
                <>
                    <section className="iv-panel-section" aria-label="AI interviewer">
                        <AiSwitch roomId={roomId} enabled={interview.aiEnabled} onChange={(aiEnabled) => patch({ aiEnabled })} onFailed={refresh} />
                    </section>
                    <NotesEditor roomId={roomId} userId={userId} />
                    <ScorecardForm
                        roomId={roomId}
                        userId={userId}
                        track={interview.track}
                        saved={reviews.find((r): r is HumanReview => r.author === "HUMAN" && r.authorId === userId)}
                        rubric={guide?.rubric}
                        onSaved={refresh}
                    />
                </>
            )}
            {canAskAi && (
                <AiReviewRequest
                    roomId={roomId}
                    diagramText={diagramText}
                    codeText={codeText}
                    solo={!isCompany}
                    saved={reviews.filter((r): r is AiReview => r.author === "AI").at(-1)}
                    onCreated={refresh}
                />
            )}
        </>
    );
}
