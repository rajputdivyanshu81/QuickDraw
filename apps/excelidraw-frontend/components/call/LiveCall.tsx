"use client";

/** Everything that needs the video SDK. It is large, so CallRoom loads this file only when a lobby opens. */

import { useEffect, useRef, useState } from "react";
import {
    hasAudio, hasScreenShare, ParticipantsAudio, ParticipantView, StreamCall, StreamVideo, useCall, useCallStateHooks, type StreamVideoParticipant,
} from "@stream-io/video-react-sdk";
import { CircleDot, EyeOff, Maximize2, Mic, MicOff, MonitorUp, MonitorX, PanelBottom, PanelRight, PhoneOff, Square, Video, VideoOff, Volume2, X } from "lucide-react";
import type { InterviewsApi } from "@/lib/interviews-api";
import { errorMessage } from "@/lib/interviews-api";
import { Popover } from "../Popover";
import type { CallDock, RoomCall } from "./call-context";
import { connectionText, deviceProblem, deviceText, initials, type CloseReason, type DeviceChoice, type DeviceKind } from "./call-logic";
import { connect, type Joined } from "./connect";

export interface LiveCallProps {
    roomId: string;
    api: InterviewsApi;
    devices: DeviceChoice;
    dock: CallDock;
    setDock: (dock: CallDock) => void;
    /** Who is missing while this person is alone in a company interview, such as "the candidate" */
    waitingFor: string | null;
    /** Brings hidden videos back to where they were. */
    onShow: () => void;
    /** Finishes the interview, or says why it cannot. Left out when there is nothing to finish. */
    finishInterview?: () => string | null;
    onJoined: () => void;
    onFailed: (message: string) => void;
    onClosed: (reason: CloseReason, message?: string) => void;
    onRecording: (recording: boolean) => void;
    onMicrophone: (microphone: NonNullable<RoomCall["microphone"]>) => void;
    /** Whether somebody else speaks now. */
    onOthersSpeak: (speak: boolean) => void;
}

export function LiveCall({ roomId, api, devices, onJoined, onFailed, onClosed, ...dock }: LiveCallProps) {
    const [joined, setJoined] = useState<Joined | null>(null);
    const latest = useRef({ devices, onJoined, onFailed, onClosed });
    latest.current = { devices, onJoined, onFailed, onClosed };
    const leaveRef = useRef(() => {});

    useEffect(() => {
        const leave = connect({
            roomId,
            api,
            devices: latest.current.devices,
            onJoined: (result) => {
                setJoined(result);
                latest.current.onJoined();
            },
            onFailed: (message) => latest.current.onFailed(message),
            onClosed: (...why) => latest.current.onClosed(...why),
        });
        leaveRef.current = leave;
        // Closing the tab does not run React's cleanup
        const gone = () => {
            leave();
            latest.current.onClosed("left");
        };
        window.addEventListener("pagehide", gone);
        return () => {
            window.removeEventListener("pagehide", gone);
            leave();
        };
    }, [roomId, api]);

    if (!joined) return null;
    const leave = (reason: CloseReason) => {
        leaveRef.current();
        onClosed(reason);
    };
    return (
        <StreamVideo client={joined.client}>
            <StreamCall call={joined.call}>
                <Dock {...dock} roomId={roomId} api={api} host={joined.ticket.host} problems={joined.problems} onLeave={leave} />
            </StreamCall>
        </StreamVideo>
    );
}

type DockProps = Omit<LiveCallProps, "devices" | "onJoined" | "onFailed" | "onClosed"> & {
    host: boolean;
    problems: string[];
    onLeave: (reason: "left" | "ended-by-me") => void;
};

function Dock({ roomId, api, host, problems, dock, setDock, onShow, waitingFor, finishInterview, onRecording, onMicrophone, onOthersSpeak, onLeave }: DockProps) {
    const { useParticipants, useRemoteParticipants, useCallCallingState, useIsCallRecordingInProgress, useIsAutoplayBlocked, useMicrophoneState } = useCallStateHooks();
    const call = useCall();
    const participants = useParticipants();
    const others = useRemoteParticipants();
    const connection = connectionText(useCallCallingState());
    const recording = useIsCallRecordingInProgress();
    const silent = useIsAutoplayBlocked();
    const { selectedDevice, isMute, optimisticIsMute } = useMicrophoneState();
    // Muted from the press on, and open only once the call really has the sound
    const isMuted = isMute || optimisticIsMute;
    // Who spoke when the call was interrupted would otherwise go on speaking
    const othersSpeak = !connection && others.some((p) => p.isSpeaking);
    const [error, setError] = useState<string | null>(problems.join(" ") || null);
    const [ending, setEnding] = useState(false);

    const tell = useRef({ onRecording, onMicrophone, onOthersSpeak });
    tell.current = { onRecording, onMicrophone, onOthersSpeak };
    useEffect(() => { tell.current.onRecording(recording); }, [recording]);
    useEffect(() => { tell.current.onMicrophone({ deviceId: selectedDevice, isMuted }); }, [selectedDevice, isMuted]);
    useEffect(() => { tell.current.onOthersSpeak(othersSpeak); }, [othersSpeak]);

    const shown = dock !== "hidden";
    // A picture of this screen inside this screen would repeat itself, so the own share is only named
    const sharing = others.filter(hasScreenShare);
    const waiting = waitingFor && !others.length && !connection ? `Waiting for ${waitingFor}` : null;

    return (
        // The board has shortcuts for letters and the space bar
        <aside id="call-dock" tabIndex={-1} aria-label="Video call" data-dock={dock} data-sharing={sharing.length > 0 || undefined} onKeyDown={(e) => e.stopPropagation()} className="call-dock">
            {/* Outside the videos, so hiding them does not cut the sound */}
            <ParticipantsAudio participants={others} />

            <div className="call-status">
                <span role="status" className="contents">
                    {recording && <b className="call-recording"><i aria-hidden="true" />Recording</b>}
                    {connection && <span className="text-marigold">{connection}</span>}
                    {waiting && <span>{waiting}</span>}
                    {participants.some((p) => p.isLocalParticipant && hasScreenShare(p)) && <span>You are sharing your screen</span>}
                    {!shown && !connection && !waiting && <span>{others.length ? `In the call with ${others.length === 1 ? others[0]!.name || "Guest" : `${others.length} others`}` : "You are in the call"}</span>}
                </span>
                {silent && <button type="button" onClick={() => void call?.resumeAudio()} className="rm-btn"><Volume2 aria-hidden="true" />Turn the sound on</button>}
                {error && (
                    <span role="alert" className="flex items-start gap-2 text-warn">
                        {error}
                        <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="rm-icon -my-2"><X /></button>
                    </span>
                )}
            </div>

            {shown && (
                <ul aria-label="People in the call" className="call-tiles">
                    {sharing.map((p) => <Tile key={`${p.sessionId}-share`} participant={p} share />)}
                    {participants.map((p) => <Tile key={p.sessionId} participant={p} />)}
                </ul>
            )}

            <Controls roomId={roomId} api={api} host={host} recording={recording} dock={dock} setDock={setDock} onShow={onShow} onError={setError} onLeave={() => onLeave("left")} onEnd={() => setEnding(true)} />
            {ending && <EndDialog roomId={roomId} api={api} finishInterview={finishInterview} onEnded={() => onLeave("ended-by-me")} onClose={() => setEnding(false)} />}
        </aside>
    );
}

function Tile({ participant, share = false }: { participant: StreamVideoParticipant; share?: boolean }) {
    const tile = useRef<HTMLLIElement>(null);
    const name = participant.name || "Guest";
    const muted = !share && !hasAudio(participant);
    const fullScreen = () => {
        const video = tile.current?.querySelector("video") as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null | undefined;
        // An iPhone can only do this with the video itself
        if (tile.current?.requestFullscreen) void tile.current.requestFullscreen().catch(() => {});
        else video?.webkitEnterFullscreen?.();
    };
    return (
        <li ref={tile} data-share={share || undefined} data-speaking={(!share && participant.isSpeaking) || undefined} className="call-tile">
            <ParticipantView participant={participant} trackType={share ? "screenShareTrack" : "videoTrack"} ParticipantViewUI={null} VideoPlaceholder={share ? null : Placeholder} muteAudio />
            <p>
                {muted && <MicOff aria-label="Muted" />}
                <span className="truncate">{name}{participant.isLocalParticipant && " (you)"}{share && ", screen"}</span>
            </p>
            {share && <button type="button" onClick={fullScreen} aria-label={`Open the screen of ${name} in full screen`} title="Full screen" className="rm-icon"><Maximize2 /></button>}
        </li>
    );
}

function Placeholder({ participant }: { participant: StreamVideoParticipant }) {
    return <div className="call-initials"><span aria-hidden="true">{initials(participant.name || "Guest")}</span></div>;
}

function Controls({ roomId, api, host, recording, dock, setDock, onShow, onError, onLeave, onEnd }: {
    roomId: string; api: InterviewsApi; host: boolean; recording: boolean; dock: CallDock;
    setDock: (dock: CallDock) => void; onShow: () => void; onError: (error: string | null) => void; onLeave: () => void; onEnd: () => void;
}) {
    const { useMicrophoneState, useCameraState, useScreenShareState } = useCallStateHooks();
    const { microphone, optimisticIsMute: micOff } = useMicrophoneState();
    const { camera, optimisticIsMute: cameraOff } = useCameraState();
    const { screenShare, optimisticIsMute: notSharing } = useScreenShareState();
    const canShare = typeof navigator.mediaDevices?.getDisplayMedia === "function";

    const toggle = async (kind: DeviceKind) => {
        onError(null);
        try {
            await (kind === "camera" ? camera : microphone).toggle();
        } catch (e) {
            onError(deviceText(kind, deviceProblem(e)));
        }
    };
    const share = async () => {
        onError(null);
        try {
            await screenShare.toggle();
        } catch (e) {
            // Closing the browser's list of screens is a choice, not a fault
            if (deviceProblem(e) !== "blocked") onError("Your screen could not be shared. Try again.");
        }
    };

    return (
        <div role="group" aria-label="Call controls" className="call-controls">
            <Control label={micOff ? "Turn the microphone on" : "Turn the microphone off"} off={micOff} onClick={() => void toggle("microphone")}>{micOff ? <MicOff /> : <Mic />}</Control>
            <Control label={cameraOff ? "Turn the camera on" : "Turn the camera off"} off={cameraOff} onClick={() => void toggle("camera")}>{cameraOff ? <VideoOff /> : <Video />}</Control>
            {canShare && <Control label={notSharing ? "Share your screen" : "Stop sharing your screen"} pressed={!notSharing} onClick={() => void share()}>{notSharing ? <MonitorUp /> : <MonitorX />}</Control>}
            {host && <Record roomId={roomId} api={api} recording={recording} onError={onError} />}
            <Popover title="Where the videos are" className="rm-icon" panelClassName="rm-menu" button={dock === "hidden" ? <EyeOff /> : <><PanelRight className={dock === "right" ? "max-md:hidden" : "hidden"} /><PanelBottom className={dock === "right" ? "md:hidden" : ""} /></>}>
                {(close) => ([
                    ["right", "On the right", PanelRight, "max-md:!hidden"], ["bottom", "Along the bottom", PanelBottom, ""], ["hidden", "Hide the videos, keep the sound", EyeOff, ""],
                ] as const).map(([place, label, Icon, only]) => (
                    <button key={place} type="button" aria-pressed={dock === place} onClick={() => { setDock(place); close(); }} className={`aria-pressed:font-bold ${only}`}><Icon size={18} aria-hidden="true" />{label}</button>
                ))}
            </Popover>
            {dock === "hidden" && <button type="button" onClick={onShow} className="rm-btn">Show videos</button>}
            <span className="flex-1" />
            <button type="button" onClick={onLeave} title="Leave the call. The others stay in it." className="rm-btn">Leave</button>
            {host && <button type="button" onClick={onEnd} title="End the call for everyone" className="rm-btn rm-btn-main"><PhoneOff aria-hidden="true" />End</button>}
        </div>
    );
}

function Control({ label, off, pressed, onClick, children }: { label: string; off?: boolean; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
    return <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} className={`rm-icon ${off ? "text-warn" : ""}`}>{children}</button>;
}

/** The provider needs some seconds to start and stop. Until everyone was told, the button waits. */
const SETTLE_MS = 20_000;

function Record({ roomId, api, recording, onError }: { roomId: string; api: InterviewsApi; recording: boolean; onError: (error: string | null) => void }) {
    const call = useCall();
    /** What was asked for and has not happened yet */
    const [wanted, setWanted] = useState<boolean | null>(null);
    const busy = wanted !== null && wanted !== recording;
    // Done, so what another interviewer does next is not mistaken for this
    if (wanted !== null && !busy) setWanted(null);
    useEffect(() => {
        if (!busy) return;
        const giveUp = setTimeout(() => setWanted(null), SETTLE_MS);
        return () => clearTimeout(giveUp);
    }, [busy]);

    const set = async (on: boolean) => {
        setWanted(on);
        onError(null);
        try {
            await api.recordCall(roomId, on);
            await call?.get().catch(() => {}); // or the message about it arrives later
        } catch (e) {
            setWanted(null);
            onError(errorMessage(e));
        }
    };

    if (busy || recording) {
        const label = busy ? (wanted ? "The recording is starting" : "The recording is stopping") : "Stop recording";
        return <button type="button" disabled={busy} aria-label={label} title={label} onClick={() => void set(false)} className="rm-icon text-warn"><Square className={busy ? "motion-safe:animate-pulse" : "fill-current"} /></button>;
    }
    return (
        <Popover title="Record" className="rm-icon" panelClassName="w-[300px] p-4 text-[15px]" button={<CircleDot />}>
            {(close) => (
                <div className="grid gap-3">
                    <p>Records faces, voices and shared screens. The board is not in it, unless you share your screen.</p>
                    <p className="text-muted">Everyone in the call sees that it is recorded.</p>
                    <button type="button" onClick={() => { void set(true); close(); }} className="rm-btn rm-btn-main">Start recording</button>
                </div>
            )}
        </Popover>
    );
}

function EndDialog({ roomId, api, finishInterview, onEnded, onClose }: { roomId: string; api: InterviewsApi; finishInterview?: () => string | null; onEnded: () => void; onClose: () => void }) {
    const call = useCall();
    const dialog = useRef<HTMLDialogElement>(null);
    const [finish, setFinish] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        if (!dialog.current?.open) dialog.current?.showModal();
    }, []);

    const end = async () => {
        setBusy(true);
        setError(null);
        try {
            const problem = finish && finishInterview?.();
            if (problem) setError(problem);
            else {
                await api.endCall(roomId, call?.id);
                return onEnded();
            }
        } catch (e) {
            setError(errorMessage(e));
        }
        setBusy(false);
    };
    return (
        <dialog ref={dialog} aria-labelledby="call-end-title" onClose={onClose} className="rm-float m-auto w-[min(460px,92vw)] p-6 backdrop:bg-black/50">
            <h2 id="call-end-title" className="rm-title !text-xl">End the call for everyone?</h2>
            <p className="mt-3">Everyone leaves the call and stays at the board. To go alone, choose Leave.</p>
            {finishInterview && (
                <label className="mt-4 flex cursor-pointer gap-3">
                    <input type="checkbox" checked={finish} disabled={busy} onChange={(e) => setFinish(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--vermilion)]" />
                    <span>Finish the interview too<small className="block text-sm text-muted">The candidate can no longer change their work.</small></span>
                </label>
            )}
            {error && <p role="alert" className="call-problem">{error}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => dialog.current?.close()} className="rm-btn">Stay in the call</button>
                <button type="button" disabled={busy} onClick={() => void end()} className="rm-btn rm-btn-main">{busy ? "Ending..." : "End the call"}</button>
            </div>
        </dialog>
    );
}
