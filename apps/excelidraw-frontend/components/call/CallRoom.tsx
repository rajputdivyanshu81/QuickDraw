"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useAuth, useUser } from "@clerk/nextjs";
import type { InterviewStatus } from "@/hooks/useInterviews";
import { canControl, type InterviewsApi } from "@/lib/interviews-api";
import { problemTitle } from "@/lib/interview-labels";
import { Notice } from "../Notice";
import { RoomCallContext, type CallDock, type RoomCall } from "./call-context";
import {
    candidateName, CLOSE_TEXT, CONNECT_PROBLEM, firstScreen, gateFor, readDock, readExternal, saveDock, saveExternal, startedText, type CloseReason, type DeviceChoice,
} from "./call-logic";
import type { LiveCallProps } from "./LiveCall";
import { Lobby } from "./Lobby";
import { useCallInfo } from "./useCallInfo";
import { useCallPeople } from "./useCallPeople";
import "./call.css";

/** Waiting longer than this for the server, people may open the board instead. */
const PATIENCE_MS = 4_000;
/** Someone who reconnects is gone for a moment. That is still the same call. */
const SAME_CALL_MS = 20_000;
const NOTICE_MS = 10_000;

const loadLiveCall = () => import("./LiveCall").then((m) => m.LiveCall);

/**
 * The video call of a room, with the board beside it. It holds the call itself, so nothing
 * that happens on the board can end it. `children` is the board.
 */
export function CallRoom({ roomId, api, socket, status, closed: closedRoom, loading, reconnecting, children }: {
    roomId: string;
    api: InterviewsApi;
    socket: WebSocket;
    status: InterviewStatus;
    /** Instead of the room, once this person may not open it any more. While they are in the call it is only instead of the board. */
    closed?: ReactNode;
    /** Shown until it is clear what to open. Gets a way to the board once that takes too long. */
    loading: (openBoard?: () => void) => ReactNode;
    reconnecting: ReactNode;
    children: ReactNode;
}) {
    const { userId } = useAuth();
    const { user } = useUser();
    const interview = status.details?.interview ?? null;
    const company = interview?.mode === "company";

    const [phase, setPhase] = useState<RoomCall["phase"]>("off");
    const people = useCallPeople(roomId, socket, phase === "in");
    const others = people.filter((p) => p.userId !== userId).map((p) => p.name);
    const { info, failed, reload: askAgain } = useCallInfo(
        roomId, api,
        // The answer depends on these
        [interview?.role, interview?.startsAt, interview?.startedAt, interview?.cancelledAt, interview?.endedAt, people.length > 0].join()
    );

    // ---- The board, or the lobby first ----

    const [cameWithout, setCameWithout] = useState(() => readExternal(roomId));
    /** Once the board was open it stays. Later lobbies open over it. */
    const [boardOpen, setBoardOpen] = useState(cameWithout);
    const screen = boardOpen ? "board" : firstScreen({ interview, refused: status.refused, info, people: people.length });
    useEffect(() => { if (screen === "board") setBoardOpen(true); }, [screen]);

    const [impatient, setImpatient] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setImpatient(true), PATIENCE_MS);
        return () => clearTimeout(timer);
    }, []);

    /** Whether this person knows about the call that is going on. They are told once. */
    const [announced, setAnnounced] = useState(false);
    const openWithoutVideo = () => {
        saveExternal(roomId, true);
        setCameWithout(true);
        setAnnounced(true);
        setBoardOpen(true);
        setPhase("off");
    };

    // ---- The call ----

    const [LiveCall, setLiveCall] = useState<ComponentType<LiveCallProps> | null>(null);
    const [devices, setDevices] = useState<DeviceChoice | null>(null);
    const [lobbyError, setLobbyError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ text: string; alert?: boolean; join?: boolean } | null>(null);
    const [recording, setRecording] = useState(false);
    const [microphone, setMicrophone] = useState<RoomCall["microphone"]>(null);
    /** Not a state, because each change of it would draw the whole room again. */
    const othersSpeak = useRef(false);

    const lobbyShown = screen === "lobby" || phase === "lobby" || phase === "joining";
    useEffect(() => {
        // The video SDK is large. Fetching it while people check their camera makes joining quick.
        if (lobbyShown) loadLiveCall().catch(() => { /* asked for again when they join */ });
    }, [lobbyShown]);

    const fail = useCallback((message: string) => {
        setPhase("lobby");
        setLobbyError(message);
        void askAgain(); // the reason may be that the call closed
    }, [askAgain]);

    const attempt = useRef(0);
    const join = async (choice: DeviceChoice) => {
        const id = ++attempt.current;
        setPhase("joining");
        setLobbyError(null);
        setNotice(null);
        setDevices(choice);
        try {
            const loaded = await loadLiveCall();
            if (id === attempt.current) setLiveCall(() => loaded);
        } catch {
            if (id === attempt.current) fail(CONNECT_PROBLEM);
        }
    };
    const joined = () => {
        setPhase("in");
        setBoardOpen(true);
        setAnnounced(true);
        setCameWithout(false);
        saveExternal(roomId, false);
    };
    const closed = (reason: CloseReason, message?: string) => {
        attempt.current++;
        setPhase("off");
        setRecording(false);
        setMicrophone(null);
        othersSpeak.current = false;
        const text = message ?? CLOSE_TEXT[reason];
        setNotice(text ? { text, join: reason === "lost" } : null);
        void askAgain();
    };
    const closeLobby = () => {
        attempt.current++;
        setPhase("off");
        setLobbyError(null);
    };

    // Everyone reads it when recording starts and stops, and at once when they join later
    const wasRecording = useRef(false);
    const onRecording = (now: boolean) => {
        if (now === wasRecording.current) return;
        wasRecording.current = now;
        setRecording(now);
        setNotice(now ? { text: "This call is being recorded: faces, voices and shared screens.", alert: true } : { text: "The recording has stopped." });
    };
    useEffect(() => { if (phase !== "in") wasRecording.current = false; }, [phase]);
    useEffect(() => {
        // A warning stays until it is read
        if (!notice || notice.alert || notice.join) return;
        const timer = setTimeout(() => setNotice(null), NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    const [dock, setDockState] = useState<CallDock>(() => readDock());
    const lastShown = useRef<CallDock>(dock === "hidden" ? "right" : dock);
    const setDock = useCallback((next: CallDock) => {
        if (next !== "hidden") lastShown.current = next;
        setDockState(next);
        saveDock(next);
    }, []);
    const showVideos = useCallback(() => setDock(lastShown.current), [setDock]);

    const available = !!info?.available;
    const open = useCallback(() => {
        if (phase === "in") {
            if (dock === "hidden") showVideos();
            document.getElementById("call-dock")?.focus();
            return;
        }
        if (phase !== "off") return;
        setNotice(null);
        if (available) return setPhase("lobby");
        if (!info) void askAgain();
        setNotice({ text: info ? "Video calls are not set up on this server yet." : "Video calls could not be reached yet. Try again in a moment." });
    }, [phase, dock, showVideos, available, info, askAgain]);

    // ---- Someone else started a call ----

    const nobody = others.length === 0 && phase !== "in";
    useEffect(() => {
        if (!nobody) return;
        const timer = setTimeout(() => setAnnounced(false), SAME_CALL_MS);
        return () => clearTimeout(timer);
    }, [nobody]);

    const value = useMemo<RoomCall>(() => ({
        available,
        phase,
        people: Math.max(people.length, phase === "in" ? 1 : 0),
        recording,
        external: company && phase !== "in" && (!available || cameWithout),
        microphone,
        othersSpeak,
        dock,
        setDock,
        open,
    }), [available, phase, people.length, recording, company, cameWithout, microphone, dock, setDock, open]);

    const finishInterview = () => {
        if (socket.readyState !== WebSocket.OPEN) return "The room is reconnecting, so the interview cannot be finished yet. Try again in a moment.";
        socket.send(JSON.stringify({ type: "interview_stage", roomId, stage: "DONE" }));
        return null;
    };

    const host = info?.host ?? (!!interview && canControl(interview.role));
    const lobby = info && (screen === "lobby" || phase === "lobby" || phase === "joining") && (
        <Lobby
            page={screen !== "board"}
            title={company ? interview.title || problemTitle(interview) : "Video call"}
            startsAt={company ? interview.startsAt : null}
            minutes={company ? interview.roundMinutes || null : null}
            openToAll={status.refused || interview?.mode === "solo"}
            candidate={company && host ? { name: candidateName(status.details?.members), inviteHref: `/interviews/${roomId}` } : undefined}
            myName={user?.fullName || user?.firstName || ""}
            people={others}
            gate={gateFor(info, interview)}
            opensAt={info.opensAt}
            joining={phase === "joining"}
            error={lobbyError}
            onJoin={(choice) => void join(choice)}
            onWithoutVideo={screen === "board" ? undefined : openWithoutVideo}
            onClose={closeLobby}
        />
    );

    if (closedRoom && phase !== "in") return closedRoom;

    return (
        <RoomCallContext.Provider value={value}>
            <div data-dock={dock} className="call-room">
                {/* Always the same place in the page, or the board would start again when someone joins or leaves */}
                {screen === "board" && <div className="call-board">{closedRoom ?? children}</div>}
                {screen === "loading" && <div className="min-w-0 flex-1">{loading(impatient || failed ? () => setBoardOpen(true) : undefined)}</div>}
                {screen === "lobby" && lobby}
                {LiveCall && devices && (phase === "joining" || phase === "in") && (
                    <LiveCall
                        roomId={roomId}
                        api={api}
                        devices={devices}
                        dock={dock}
                        setDock={setDock}
                        onShow={showVideos}
                        waitingFor={company ? (host ? "the candidate" : "the interviewer") : null}
                        finishInterview={company && interview.startedAt && !interview.endedAt ? finishInterview : undefined}
                        onJoined={joined}
                        onFailed={fail}
                        onClosed={closed}
                        onRecording={onRecording}
                        onMicrophone={setMicrophone}
                        onOthersSpeak={(speak) => { othersSpeak.current = speak; }}
                    />
                )}
            </div>
            {screen === "board" && lobby}

            {screen !== "loading" && (
                <div className="call-notices">
                    {reconnecting}
                    {notice && (
                        <Notice role={notice.alert ? "alert" : "status"}>
                            {notice.text}
                            <span className="flex gap-2">
                                {notice.join && <button type="button" onClick={open} className="rm-btn rm-btn-main">Join again</button>}
                                <button type="button" onClick={() => setNotice(null)} className="rm-btn">OK</button>
                            </span>
                        </Notice>
                    )}
                    {screen === "board" && available && phase === "off" && others.length > 0 && !announced && (
                        <Notice>
                            {startedText(others)}
                            <span className="flex gap-2">
                                <button type="button" onClick={() => { setAnnounced(true); open(); }} className="rm-btn rm-btn-main">Join</button>
                                <button type="button" onClick={() => setAnnounced(true)} className="rm-btn">Not now</button>
                            </span>
                        </Notice>
                    )}
                </div>
            )}
        </RoomCallContext.Provider>
    );
}
