"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { ConnectionError, ConnectionErrorReason, DisconnectReason } from "livekit-client";
import { VOICE_ALIVE_MS, type VoiceAlive, type VoiceRefusal, type VoiceTicket } from "@repo/common/voice";
import { HTTP_BACKEND } from "@/config";
import { formatDate } from "@/lib/interview-labels";

const FAILED = "Could not start the AI interviewer";
const TIME_OVER = "The time of this call is over, so the AI interviewer has left. You can start it again.";
const NOT_LET_IN = "The voice service did not let you in. Try again in a minute. If that does not help, its minutes for this month may be used up.";
/** The person or the server ended it, so nothing went wrong. */
const ON_PURPOSE = [ConnectionErrorReason.Cancelled, ConnectionErrorReason.LeaveRequest];
/** The AI ends the call at the same moment, and sometimes a little earlier. */
const NEAR_END_MS = 15_000;
/** Logins are valid for a minute. A page that closes cannot get a new one, so a fresh one is always at hand. */
const LOGIN_MS = VOICE_ALIVE_MS / 3;

interface VoiceCall extends Pick<VoiceTicket, "token" | "url"> {
    id: string;
    /** By the clock of this computer. */
    endsAt: number;
}

/**
 * One call with the AI interviewer. All people share the voice minutes of a month, so the server counts them. It is told
 * every minute that this person is still there, and once when they leave.
 */
export function useVoiceCall(roomId: string) {
    const { getToken } = useAuth();
    const getLogin = useRef(getToken);
    getLogin.current = getToken;
    const [call, setCall] = useState<VoiceCall | null>(null);
    const [isStarting, setIsStarting] = useState(false);
    /** Why there is no call, or no call any more. */
    const [message, setMessage] = useState<string | null>(null);

    const leave = useCallback((why: string | null = null) => {
        setCall(null);
        setMessage(why);
    }, []);

    const isBusy = useRef(false);
    const start = useCallback(async () => {
        // React runs effects twice in development, and the server counts each start
        if (isBusy.current) return;
        isBusy.current = true;
        setIsStarting(true);
        setMessage(null);
        try {
            const res = await fetch(`${HTTP_BACKEND}/api/livekit/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getLogin.current()}` },
                body: JSON.stringify({ roomName: `interview-${roomId}` })
            });
            const answer = await res.json() as VoiceTicket | VoiceRefusal;
            if ("token" in answer) {
                const { token, url, call } = answer;
                setCall({ token, url, id: call.id, endsAt: Date.now() + call.msLeft });
            } else {
                setMessage([answer.message || FAILED, answer.again && `New ones come on ${formatDate(answer.again)}.`].filter(Boolean).join(" "));
            }
        } catch (e) {
            console.error(e);
            setMessage(FAILED);
        } finally {
            isBusy.current = false;
            setIsStarting(false);
        }
    }, [roomId]);

    const id = call?.id;
    useEffect(() => {
        if (!id) return;
        let login: string | null = null, isOver = false, ticks = 0;
        const tell = (left: boolean) => fetch(`${HTTP_BACKEND}/api/livekit/calls/${id}/alive`, {
            method: "POST",
            keepalive: left,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${login}` },
            body: JSON.stringify({ left })
        });
        const tick = async () => {
            login = await getLogin.current();
            if (isOver || ++ticks % (VOICE_ALIVE_MS / LOGIN_MS) !== 0) return;
            const res = await tell(false);
            if (isOver || !res.ok) return;
            const { msLeft } = await res.json() as VoiceAlive;
            if (isOver) return;
            // The interview is finished, or this person started another call
            if (msLeft === null) leave();
            else setCall((now) => now?.id === id ? { ...now, endsAt: Date.now() + msLeft } : now);
        };
        // A sign that does not arrive changes nothing. The server asks LiveKit before it believes that somebody left.
        const safely = () => void tick().catch(() => {});
        void getLogin.current().then((first) => { login ??= first; }, () => {});
        const timer = setInterval(safely, LOGIN_MS);
        const closing = () => {
            isOver = true;
            void tell(true).catch(() => {});
        };
        window.addEventListener("pagehide", closing);
        return () => {
            clearInterval(timer);
            window.removeEventListener("pagehide", closing);
            if (isOver) return;
            isOver = true;
            void getLogin.current().then((last) => { login = last; return tell(true); }).catch(() => {});
        };
    }, [id, leave]);

    const endsAt = call?.endsAt;
    useEffect(() => {
        if (endsAt === undefined) return;
        const timer = setTimeout(() => leave(TIME_OVER), Math.max(0, endsAt - Date.now()));
        return () => clearTimeout(timer);
    }, [endsAt, leave]);

    /** LiveKit ended the connection, or this person did. */
    const onDisconnected = useCallback((reason?: DisconnectReason) => {
        if (endsAt !== undefined && endsAt - Date.now() < NEAR_END_MS) leave(TIME_OVER);
        else if (reason === undefined || reason === DisconnectReason.CLIENT_INITIATED) leave();
        else if (reason === DisconnectReason.DUPLICATE_IDENTITY) leave("You started the AI interviewer in another window, so it goes on there.");
        else if (reason === DisconnectReason.ROOM_DELETED) leave("The AI interviewer has left the call.");
        else leave("The connection to the AI interviewer broke off. Start it again to go on.");
    }, [endsAt, leave]);

    /** LiveKit says this after `onDisconnected`. A microphone that does not work comes here too, and the panel tells that. */
    const onError = useCallback((error: Error) => {
        if (error instanceof ConnectionError && !ON_PURPOSE.includes(error.reason)) leave(NOT_LET_IN);
    }, [leave]);

    return { call, isStarting, message, start, leave, onDisconnected, onError };
}
