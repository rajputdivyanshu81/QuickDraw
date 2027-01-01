"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useInterviewStatus, type InterviewStatus } from "@/hooks/useInterviews";
import { useInterviewStage } from "@/hooks/useInterviewStage";
import { useRoomSocket } from "@/hooks/useRoomSocket";
import { interviewRoomPath, interviewTitle } from "@/lib/interview-labels";
import { canControl, type InterviewDetails } from "@/lib/interviews-api";
import { Tools } from "./InterviewerPanel";
import { StageBar } from "./StageBar";
import "./interview.css";

/** The interviewer's tools in a window of their own, so nothing private is on the screen they share. */
export function InterviewerConsole({ roomId }: { roomId: string }) {
    const { userId } = useAuth();
    const room = useRoomSocket(roomId);
    const status = useInterviewStatus(roomId);
    const { details, refused } = status;

    const problem = room.error
        ?? (refused || (details && !canControl(details.interview.role)) ? "Only the interviewers can open this window." : null)
        ?? (details?.interview.mode === "solo" ? "Practice has no interviewer window. The tools are inside the room." : null);

    return (
        <div className="iv iv-room iv-console">
            {problem
                ? <p role="alert" className="iv-panel-section">{problem} <Link className="iv-link" href="/interviews">All interviews</Link></p>
                : !userId || !details || !room.socket
                    ? <p role="status" className="iv-panel-section">Opening your tools…</p>
                    : (
                        <Live
                            roomId={roomId}
                            userId={userId}
                            details={details}
                            status={status}
                            // RoomSocket has everything the stage bar uses from a WebSocket
                            socket={room.socket as unknown as WebSocket}
                            offline={room.status === "reconnecting"}
                        />
                    )}
        </div>
    );
}

function Live({ roomId, userId, details, status: { refresh, patch }, socket, offline }: {
    roomId: string;
    userId: string;
    details: InterviewDetails;
    status: InterviewStatus;
    socket: WebSocket;
    offline: boolean;
}) {
    const { interview } = details;
    const { live, setStage, setPaused, announce } = useInterviewStage(roomId, socket, interview);

    // Someone may reveal a requirement or change the AI from inside the room
    const outdated = !!live && (live.revealedHints !== interview.revealedHints
        || live.aiEnabled !== interview.aiEnabled || !live.aiPaused !== !interview.aiPaused);
    useEffect(() => { if (outdated) void refresh(); }, [outdated, refresh]);
    // They may also show another problem there. The socket says that something changed, and the problem itself comes over HTTP.
    const followsProblem = !interview.track;
    useEffect(() => {
        if (!followsProblem) return;
        const onMessage = (event: MessageEvent) => {
            if (JSON.parse(event.data).type === "interview_state") void refresh();
        };
        socket.addEventListener("message", onMessage);
        return () => socket.removeEventListener("message", onMessage);
    }, [followsProblem, refresh, socket]);

    return (
        <>
            <header>
                <p className="iv-private">Private. Do not share this window. <small>Share the room instead.</small></p>
                {live && (
                    <StageBar
                        live={live}
                        track={interview.track}
                        roundMinutes={interview.roundMinutes}
                        canControl
                        cancelled={!!interview.cancelledAt}
                        onStage={setStage}
                        onPause={setPaused}
                        confirmStart
                    />
                )}
                {offline && <p role="alert" className="iv-alert">Connection lost. Reconnecting. Your notes are kept in this browser, but the stage buttons do nothing until then.</p>}
            </header>
            <main>
                <div className="iv-console-head">
                    <h1>{interviewTitle(interview)}</h1>
                    <Link className="iv-link" href={interviewRoomPath(roomId)} target="_blank">Open the room</Link>
                </div>
                <div className="iv-console-tools">
                    <Tools
                        roomId={roomId}
                        live={live}
                        userId={userId}
                        details={details}
                        refresh={refresh}
                        patch={(change) => { patch(change); announce(); }}
                        ownWindow
                    />
                </div>
            </main>
        </>
    );
}
