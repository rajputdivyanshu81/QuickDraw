"use client";

import { useCallback, useEffect, useState } from "react";
import type { DsaProgress, SaveDsaProgress } from "@repo/common/dsa";
import { statusOf, type DsaStatus } from "@/lib/dsa-progress";
import type { InterviewsApi } from "@/lib/interviews-api";

export type SaveResult = (problemId: string, result: NonNullable<SaveDsaProgress["result"]>) => Promise<boolean>;

/**
 * The marks of one person in a room, and a way to add one after Submit. Off in an interview,
 * where nothing is saved. Without an answer from the server there are just no marks.
 */
export function useDsaProgress(api: InterviewsApi, roomId: string, on: boolean) {
    const [progress, setProgress] = useState<Record<string, DsaProgress>>({});

    useEffect(() => {
        if (!on) return;
        let stopped = false;
        api.dsaProgress().then(({ progress }) => {
            // A result that was saved meanwhile is newer
            if (!stopped) setProgress((now) => ({ ...Object.fromEntries(progress.map((p) => [p.problemId, p])), ...now }));
        }, () => { /* see above */ });
        return () => { stopped = true; };
    }, [api, on]);

    /** Never fails. false means that it was not saved. */
    const save: SaveResult = useCallback(async (problemId, result) => {
        try {
            const { progress } = await api.saveDsaProgress(problemId, { room: roomId, result });
            setProgress((now) => ({ ...now, [problemId]: progress }));
            return true;
        } catch {
            return false;
        }
    }, [api, roomId]);

    const markOf = useCallback((problemId: string): DsaStatus => statusOf(progress[problemId]), [progress]);
    return { markOf, save };
}
