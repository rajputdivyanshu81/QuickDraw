"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InterviewStage, InterviewState } from "@repo/common/types";
import type { LiveInterview } from "@/lib/interviews-api";
import { clockOffset, withPause, withStage } from "@/lib/interview-stages";

export interface LiveStage extends InterviewState {
    offset: number;
}

/**
 * The stage and timer everyone in the room shares. null in ordinary rooms.
 * `interview` comes over HTTP and is shown until the socket answers with the exact time.
 */
export function useInterviewStage(roomId: string, socket: WebSocket, interview: LiveInterview | undefined) {
    const [fromSocket, setLive] = useState<LiveStage | null>(null);
    const live = useMemo<LiveStage | null>(
        () => fromSocket ?? (interview ? { ...interview, stage: interview.stage as InterviewStage, serverNow: new Date().toISOString(), offset: 0 } : null),
        [fromSocket, interview]
    );
    const latest = useRef(live);
    latest.current = live;
    const unconfirmed = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => {
        const refresh = () => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "interview_refresh", roomId }));
        };
        const onMessage = (event: MessageEvent) => {
            const data = JSON.parse(event.data);
            if (data.type !== "interview_state") return;
            clearTimeout(unconfirmed.current);
            setLive({ ...data, offset: clockOffset(data, Date.now()) });
        };
        socket.addEventListener("message", onMessage);
        socket.addEventListener("open", refresh); // after a reconnect
        refresh();
        return () => {
            clearTimeout(unconfirmed.current);
            socket.removeEventListener("message", onMessage);
            socket.removeEventListener("open", refresh);
        };
    }, [roomId, socket]);

    const change = useCallback((expected: (live: LiveStage) => LiveStage, message: object) => {
        // The timer cannot start for the others while offline, so do not pretend it did
        if (!latest.current || socket.readyState !== WebSocket.OPEN) return;
        setLive(expected(latest.current));
        socket.send(JSON.stringify({ ...message, roomId }));
        // No answer means it may not have been saved. Ask what the server has.
        clearTimeout(unconfirmed.current);
        unconfirmed.current = setTimeout(() => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "interview_refresh", roomId }));
        }, 8000);
    }, [roomId, socket]);

    const setStage = useCallback((stage: InterviewStage, minutes?: number) => {
        change((live) => withStage(live, stage, minutes, Date.now()), { type: "interview_stage", stage, minutes });
    }, [change]);
    const setPaused = useCallback((paused: boolean) => {
        change((live) => withPause(live, paused, Date.now()), { type: "interview_pause", paused });
    }, [change]);

    /** Tells everyone about a change made over HTTP, such as the AI being switched on. */
    const announce = useCallback(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "interview_refresh", roomId }));
    }, [roomId, socket]);

    return { live, setStage, setPaused, announce };
}
