"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { HTTP_BACKEND } from "@/config";
import { createInterviewsApi, InterviewApiError, type InterviewDetails, type LiveInterview } from "@/lib/interviews-api";

/** The same client for the life of the component, whatever Clerk re-renders. */
export function useInterviewsApi() {
    const { getToken } = useAuth();
    const latest = useRef(getToken);
    latest.current = getToken;
    return useMemo(() => createInterviewsApi({
        baseUrl: HTTP_BACKEND,
        getToken: (options) => latest.current(options),
    }), []);
}

/** Loads on mount and again on `reload`. Old data stays on screen while reloading. */
export function useLoad<T>(load: () => Promise<T>) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<unknown>(null);
    const newest = useRef(0);

    const reload = useCallback(async () => {
        const id = ++newest.current;
        try {
            const result = await load();
            if (id !== newest.current) return;
            setData(result);
            setError(null);
        } catch (e) {
            if (id === newest.current) setError(e);
        }
    }, [load]);

    useEffect(() => {
        void reload();
        return () => { newest.current++; };
    }, [reload]);

    return { data, setData, error, reload };
}

const POLL_MS = 15_000;

export type InterviewStatus = ReturnType<typeof useInterviewStatus>;

/**
 * Keeps an interview up to date inside a room. The room also calls `refresh` when the
 * socket reports a change. Asking every 15 seconds covers messages that were missed.
 * `details` is null until the first answer, and for anyone who may not see the interview.
 */
export function useInterviewStatus(roomId: string) {
    const api = useInterviewsApi();
    const [details, setDetails] = useState<InterviewDetails | null>(null);
    const newest = useRef(0);

    const refresh = useCallback(async () => {
        const id = ++newest.current;
        try {
            const result = await api.get(roomId);
            if (id === newest.current) setDetails(result);
            return true;
        } catch (e) {
            const refused = e instanceof InterviewApiError && !e.session && (e.status === 403 || e.status === 404);
            if (refused && id === newest.current) setDetails(null);
            return !refused;
        }
    }, [api, roomId]);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        let stopped = false;
        const poll = async () => {
            // An ordinary room has no interview. Asking again would not change that.
            const again = document.hidden || await refresh();
            if (again && !stopped) timer = setTimeout(poll, POLL_MS);
        };
        void poll();
        return () => {
            stopped = true;
            newest.current++;
            clearTimeout(timer);
        };
    }, [refresh]);

    /** Shows a change we just made, and ignores any older answer still on its way. */
    const patch = useCallback((change: Partial<LiveInterview>) => {
        newest.current++;
        setDetails((current) => current && { ...current, interview: { ...current.interview, ...change } });
    }, []);

    return { details, refresh, patch };
}
