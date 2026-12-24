"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { HTTP_BACKEND } from "@/config";
import { createInterviewsApi, InterviewApiError, type Interview, type InterviewDetails, type LiveInterview } from "@/lib/interviews-api";
import { ASLEEP_AFTER_MS, wakeBackends } from "@/lib/wake-backends";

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

/** Runs `refresh` every `ms` while the page is on screen, and when someone comes back to it. With null, only then. */
export function useRefresh(refresh: () => unknown, ms: number | null) {
    const latest = useRef(refresh);
    latest.current = refresh;
    useEffect(() => {
        const run = () => { if (!document.hidden) void latest.current(); };
        const timer = ms === null ? undefined : setInterval(run, ms);
        document.addEventListener("visibilitychange", run);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", run);
        };
    }, [ms]);
}

/** The time, moved on every half minute. null on the server, whose clock and time zone are not the reader's. */
export function useNow(): number | null {
    const [now, setNow] = useState<number | null>(null);
    useEffect(() => setNow(Date.now()), []);
    useRefresh(() => setNow(Date.now()), 30_000);
    return now;
}

/** Interviews that are still to come. One that was just cancelled stays, so that it can be undone. */
export function useUpcoming() {
    const api = useInterviewsApi();
    const { data, setData, error, reload } = useLoad(api.upcoming);
    const [cancelled, setCancelled] = useState<Interview[]>([]);
    useRefresh(reload, 30_000);

    const loaded = data?.interviews;
    const interviews = useMemo(
        () => loaded && [...loaded, ...cancelled.filter((c) => !loaded.some((i) => i.roomId === c.roomId))],
        [loaded, cancelled]
    );

    const setCancelledAt = useCallback((interview: Interview, cancelledAt: string | null) => {
        const changed = { ...interview, cancelledAt };
        const without = (all: Interview[]) => all.filter((i) => i.roomId !== interview.roomId);
        setCancelled((all) => (cancelledAt ? [...without(all), changed] : without(all)));
        setData((current) => current && { interviews: cancelledAt ? without(current.interviews) : [...without(current.interviews), changed] });
        return reload();
    }, [reload, setData]);

    return { interviews, error, reload, setCancelledAt };
}
export type Upcoming = ReturnType<typeof useUpcoming>;

const POLL_MS = 15_000;

function readCache(key: string): LiveInterview | null {
    try {
        return JSON.parse(sessionStorage.getItem(key) ?? "null");
    } catch {
        return null;
    }
}

export function writeCache(key: string, interview: LiveInterview | null) {
    try {
        if (interview) sessionStorage.setItem(key, JSON.stringify(interview));
        else sessionStorage.removeItem(key);
    } catch { /* storage is full or blocked, so the next load just waits for the server */ }
}

export type InterviewStatus = ReturnType<typeof useInterviewStatus>;

/**
 * Keeps an interview up to date inside a room. The room also calls `refresh` when the
 * socket reports a change. Asking every 15 seconds covers messages that were missed.
 * `details` is null until the first answer, and for anyone who may not see the interview.
 */
export function useInterviewStatus(roomId: string) {
    const api = useInterviewsApi();
    const { userId } = useAuth();
    const cacheKey = `interview:${roomId}:${userId}`;
    const [details, setDetails] = useState<InterviewDetails | null>(null);
    /** The server said no: this is an ordinary room, or this person may not see the interview. */
    const [refused, setRefused] = useState(false);
    const newest = useRef(0);

    // A reload shows what this tab last saw at once. The server's answer replaces it.
    // It only affects the layout: the server checks every request again.
    useEffect(() => {
        const interview = userId ? readCache(cacheKey) : null;
        if (interview) setDetails((current) => current ?? { interview, reviews: [] });
    }, [cacheKey, userId]);
    useEffect(() => {
        if (details && userId) writeCache(cacheKey, details.interview);
    }, [cacheKey, details, userId]);

    const refresh = useCallback(async () => {
        const id = ++newest.current;
        try {
            const result = await api.get(roomId);
            if (id === newest.current) {
                setDetails(result);
                setRefused(false);
            }
            return true;
        } catch (e) {
            const refused = e instanceof InterviewApiError && !e.session && (e.status === 403 || e.status === 404);
            if (refused && id === newest.current) {
                setDetails(null);
                setRefused(true);
                writeCache(cacheKey, null);
            }
            return !refused;
        }
    }, [api, cacheKey, roomId]);

    useEffect(() => {
        if (!userId) return; // Clerk is still loading
        let timer: ReturnType<typeof setTimeout>;
        let stopped = false;
        const poll = async () => {
            // An ordinary room has no interview. Asking again would not change that.
            const again = document.hidden || await refresh();
            if (again && !stopped) timer = setTimeout(poll, POLL_MS);
        };
        // The stage bar needs only this, so it does not wait for reviews and members.
        const first = newest.current;
        api.getInterview(roomId).then(({ interview }) => {
            if (!stopped && newest.current <= first + 1) setDetails((current) => ({ reviews: [], ...current, interview }));
        }, () => { /* the full request below reports it */ });
        void poll();
        // The first request may have given up while the server was starting
        const asked = Date.now();
        void wakeBackends().http.then((awake) => {
            if (awake && !stopped && Date.now() - asked > ASLEEP_AFTER_MS) void refresh();
        });
        return () => {
            stopped = true;
            newest.current++;
            clearTimeout(timer);
        };
    }, [api, refresh, roomId, userId]);

    /** Shows a change we just made, and ignores any older answer still on its way. */
    const patch = useCallback((change: Partial<LiveInterview>) => {
        newest.current++;
        setDetails((current) => current && { ...current, interview: { ...current.interview, ...change } });
    }, []);

    return { details, refused, refresh, patch };
}
