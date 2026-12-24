"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import type { CallInfo } from "@repo/common/call";
import type { InterviewsApi } from "@/lib/interviews-api";
import { waitUntilOpen } from "./call-logic";

const RETRY_MS = [2_000, 5_000, 15_000];

/**
 * What the server says about video in this room. Asked again when `changes` does, when the
 * call opens for a candidate, and after a failure. `info` is null until the first answer.
 */
export function useCallInfo(roomId: string, api: Pick<InterviewsApi, "callInfo">, changes: string) {
    const { userId } = useAuth(); // no answer without it
    const [info, setInfo] = useState<CallInfo | null>(null);
    const [failures, setFailures] = useState(0);
    const newest = useRef(0);

    const reload = useCallback(async () => {
        const id = ++newest.current;
        try {
            const answer = await api.callInfo(roomId);
            if (id !== newest.current) return;
            setInfo(answer);
            setFailures(0);
        } catch {
            if (id === newest.current) setFailures((n) => n + 1);
        }
    }, [api, roomId]);

    useEffect(() => {
        if (!userId) return;
        void reload();
        return () => { newest.current++; };
    }, [reload, userId, changes]);

    useEffect(() => {
        if (!failures) return;
        const timer = setTimeout(reload, RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]);
        return () => clearTimeout(timer);
    }, [failures, reload]);

    // `info` is a new object after every answer, so this carries on until the server says it is open
    useEffect(() => {
        if (!info?.opensAt) return;
        const timer = setTimeout(reload, waitUntilOpen(info.opensAt, Date.now()));
        return () => clearTimeout(timer);
    }, [info, reload]);

    return { info, failed: failures > 0, reload };
}
