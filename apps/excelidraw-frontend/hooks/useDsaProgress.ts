"use client";

import { useCallback, useEffect, useState } from "react";
import { MAX_SUBMISSION_CHARS, type DsaProgress, type SaveDsaProgress } from "@repo/common/dsa";
import { localDay, statusOf, type DsaStatus } from "@/lib/dsa-progress";
import { InterviewApiError, type InterviewsApi } from "@/lib/interviews-api";

type Result = NonNullable<SaveDsaProgress["result"]>;
/** What Submit said. With `submission` the answer itself is kept too. */
export type SaveResult = (problemId: string, result: Pick<Result, "solved" | "language"> & {
    submission?: Omit<NonNullable<Result["submission"]>, "id">;
}) => Promise<boolean>;

const RETRY_MS = 2_000;
/** The answer did not come, so it may or may not be saved. */
const isUnsure = (e: unknown) => e instanceof InterviewApiError && (e.status === 0 || e.status >= 500);

/**
 * The marks of one person in a room, and a way to add one after Submit. Off in an interview,
 * where nothing is saved. Without an answer from the server there are just no marks.
 */
export function useDsaProgress(api: InterviewsApi, roomId: string, on: boolean) {
    const [progress, setProgress] = useState<Record<string, DsaProgress>>({});
    /** Goes up after each save, for a list that has to load again. */
    const [saves, setSaves] = useState(0);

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
    const save: SaveResult = useCallback(async (problemId, { submission, ...result }) => {
        const kept = submission && submission.code.length <= MAX_SUBMISSION_CHARS;
        // The same id both times, so the answer is kept once even if the first try did arrive
        const body: SaveDsaProgress = { room: roomId, result: { ...result, day: localDay(new Date()), ...(kept && { submission: { id: crypto.randomUUID(), ...submission } }) } };
        const send = () => api.saveDsaProgress(problemId, body);
        try {
            const { progress } = await send().catch(async (e) => {
                if (!isUnsure(e)) throw e;
                await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
                return send();
            });
            setProgress((now) => ({ ...now, [problemId]: progress }));
            setSaves((n) => n + 1);
            return true;
        } catch {
            return false;
        }
    }, [api, roomId]);

    const markOf = useCallback((problemId: string): DsaStatus => statusOf(progress[problemId]), [progress]);
    return { markOf, save, saves };
}
