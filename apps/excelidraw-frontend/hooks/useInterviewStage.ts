"use client";

import { useCallback, useEffect, useState } from "react";
import type { InterviewStage, InterviewState } from "@repo/common/types";
import { clockOffset } from "@/lib/interview-stages";

export interface LiveStage extends InterviewState {
    offset: number;
}

/** The stage and timer everyone in the room shares. null until the server answers, and in ordinary rooms. */
export function useInterviewStage(roomId: string, socket: WebSocket) {
    const [live, setLive] = useState<LiveStage | null>(null);

    useEffect(() => {
        const refresh = () => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "interview_refresh", roomId }));
        };
        const onMessage = (event: MessageEvent) => {
            const data = JSON.parse(event.data);
            if (data.type === "interview_state") setLive({ ...data, offset: clockOffset(data, Date.now()) });
        };
        socket.addEventListener("message", onMessage);
        socket.addEventListener("open", refresh); // after a reconnect
        refresh();
        return () => {
            socket.removeEventListener("message", onMessage);
            socket.removeEventListener("open", refresh);
        };
    }, [roomId, socket]);

    const setStage = useCallback((stage: InterviewStage, minutes?: number) => {
        socket.send(JSON.stringify({ type: "interview_stage", roomId, stage, minutes }));
    }, [roomId, socket]);

    /** Tells everyone about a change made over HTTP, such as the AI being switched on. */
    const announce = useCallback(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "interview_refresh", roomId }));
    }, [roomId, socket]);

    return { live, setStage, announce };
}
