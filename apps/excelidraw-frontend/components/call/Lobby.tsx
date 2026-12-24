"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Mic, MicOff, Video, VideoOff, X } from "lucide-react";
import { deviceText, initials, openingTime, plannedTime, startedText, type DeviceChoice, type DeviceKind, type DeviceProblem, type Gate } from "./call-logic";
import { MicLevel } from "./MicLevel";
import { usePreview } from "./usePreview";

export interface LobbyProps {
    /** On its own before the board, or in a dialog over it. */
    page: boolean;
    title: string;
    startsAt: string | null;
    minutes: number | null;
    /** The room is not private, so its owner cannot decide who joins. */
    openToAll: boolean;
    /** Only for the hosts of a company interview. The name is undefined until it is known, and null when nobody joined. */
    candidate?: { name: string | null | undefined; inviteHref: string };
    myName: string;
    /** Who is in the call already */
    people: string[];
    gate: Gate;
    opensAt: string | null;
    joining: boolean;
    error: string | null;
    onJoin: (devices: DeviceChoice) => void;
    /** Into the room without our video. Only on the page. */
    onWithoutVideo?: () => void;
    onClose?: () => void;
}

export function Lobby(props: LobbyProps) {
    const { page, title, onClose } = props;
    if (page) return <main className="call-lobby-page"><LobbyBody {...props} heading={<h1>{title}</h1>} /></main>;
    return (
        <LobbyDialog onClose={onClose}>
            {(close) => (
                <LobbyBody {...props} heading={
                    <header className="flex items-start justify-between gap-4">
                        <h2 id="call-lobby-title">{title}</h2>
                        <button type="button" aria-label="Close" onClick={close} className="rm-icon -mr-2 -mt-1"><X /></button>
                    </header>
                } />
            )}
        </LobbyDialog>
    );
}

function LobbyDialog({ onClose, children }: { onClose?: () => void; children: (close: () => void) => ReactNode }) {
    // The native dialog traps focus and closes on Escape
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (!dialog.current?.open) dialog.current?.showModal();
    }, []);
    return (
        <dialog
            ref={dialog}
            aria-labelledby="call-lobby-title"
            onClose={onClose}
            onKeyDown={(e) => e.stopPropagation()} // the board has shortcuts
            className="rm-float m-auto max-h-[94dvh] w-[min(860px,94vw)] overflow-y-auto p-5 backdrop:bg-black/50 sm:p-6"
        >
            {children(() => dialog.current?.close())}
        </dialog>
    );
}

const PREVIEW_TEXT: Record<DeviceProblem, string> = {
    blocked: "Your camera is blocked", missing: "No camera found", busy: "Your camera is in use", failed: "Your camera did not start",
};

function LobbyBody({ heading, page, startsAt, minutes, openToAll, candidate, myName, people, gate, opensAt, joining, error, onJoin, onWithoutVideo }: LobbyProps & { heading: ReactNode }) {
    const early = gate === "early";
    const usable = gate === "open" || early;
    const { camera, mic, speaker, forCall } = usePreview(usable && !joining);
    const video = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        if (video.current) video.current.srcObject = camera.stream;
    }, [camera.stream]);

    // Someone who waits here comes in by themselves, unless they do not want that
    const [joinWhenOpen, setJoinWhenOpen] = useState(true);
    const waited = useRef(early);
    const join = useRef(() => {});
    join.current = () => onJoin(forCall());
    useEffect(() => {
        if (gate === "open" && waited.current && joinWhenOpen) join.current();
        waited.current = early;
        // Only when it opens, not when the box is ticked later
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gate]);

    return (
        <div className={`call-lobby ${usable ? "" : "call-lobby-shut"}`}>
            <div className="call-lobby-head">
                {heading}
                {(startsAt || minutes) && <p className="mt-3 text-muted">{[startsAt && plannedTime(startsAt), minutes && `${minutes} minutes`].filter(Boolean).join(", ")}</p>}
            </div>
            {usable && (
                <section aria-label="Camera and microphone" className="call-lobby-devices">
                    <div className="call-preview">
                        {camera.stream
                            ? <video ref={video} autoPlay playsInline muted aria-label="Your camera" />
                            : <><b aria-hidden="true">{initials(myName)}</b><p>{joining ? "Joining the call" : camera.problem ? PREVIEW_TEXT[camera.problem] : camera.starting ? "Starting your camera" : "Your camera is off"}</p></>}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <DeviceButton kind="camera" on={camera.on} onClick={camera.toggle} disabled={joining} />
                        <DeviceButton kind="microphone" on={mic.on} onClick={mic.toggle} disabled={joining} />
                    </div>
                    <MicLevel stream={mic.stream} />
                    {camera.starting || mic.starting ? <p role="status" className="call-note">If your browser asks, allow the camera and the microphone.</p> : null}
                    {camera.problem && <p role="alert" className="call-problem">{deviceText("camera", camera.problem)}</p>}
                    {mic.problem && <p role="alert" className="call-problem">{deviceText("microphone", mic.problem)}</p>}
                    {(camera.problem || mic.problem) && <p className="call-note">You can also join without {camera.problem && mic.problem ? "them" : "it"}.</p>}
                    <div className="call-pickers">
                        <Picker label="Camera" {...camera} disabled={joining} />
                        <Picker label="Microphone" {...mic} disabled={joining} />
                        <Picker label="Speaker" {...speaker} disabled={joining} />
                    </div>
                </section>
            )}

            <div className="call-lobby-body">
                {candidate && gate !== "cancelled" && candidate.name !== undefined && (
                    <div>
                        <h3>Candidate</h3>
                        {candidate.name === null
                            ? <p>Nobody yet. <Link href={candidate.inviteHref} className="rm-link">Send the invite link to your candidate.</Link></p>
                            : <p>{candidate.name}</p>}
                    </div>
                )}
                {people.length > 0 && <p className="border-l-4 border-marigold pl-3">{people.length === 1 ? `${people[0]} is in the call` : startedText(people)}</p>}

                {gate === "cancelled" && <p role="status" className="text-lg">This interview was cancelled.</p>}
                {gate === "ended" && <p role="status" className="text-lg">This interview has ended, so the call is closed.</p>}
                {early && opensAt && (
                    <div>
                        <p role="status" className="text-lg">You can join from {openingTime(opensAt, Date.now())}.</p>
                        <label className="mt-3 flex cursor-pointer items-center gap-3">
                            <input type="checkbox" checked={joinWhenOpen} onChange={(e) => setJoinWhenOpen(e.target.checked)} className="h-[18px] w-[18px] accent-[var(--vermilion)]" />
                            Join by itself when it opens. Keep this page open.
                        </label>
                    </div>
                )}

                {error && <p role="alert" className="call-problem">{error}</p>}
                {gate === "open" && (
                    <div>
                        <button type="button" disabled={joining} onClick={() => join.current()} className="rm-btn rm-btn-main !h-12 !px-6 !text-base">{joining ? "Joining..." : page ? "Join the room" : "Join the call"}</button>
                    </div>
                )}
                {usable && openToAll && <p className="call-note">Anyone who is signed in and has the link or the number of this room can join.</p>}
                {usable && <p className="call-note">This call may be recorded. You will see a mark when it is.</p>}
                {onWithoutVideo && (
                    <p className="border-t border-rule pt-5">
                        {usable && "Using Meet or Zoom? "}
                        <button type="button" onClick={onWithoutVideo} className="rm-link text-left">{usable ? "Open the room without video" : "Open the room"}</button>
                    </p>
                )}
            </div>
        </div>
    );
}

function DeviceButton({ kind, on, onClick, disabled }: { kind: DeviceKind; on: boolean; onClick: () => void; disabled: boolean }) {
    const Icon = kind === "camera" ? (on ? Video : VideoOff) : on ? Mic : MicOff;
    return (
        <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className="rm-btn">
            <Icon aria-hidden="true" />{kind === "camera" ? "Camera" : "Microphone"} {on ? "on" : "off"}
        </button>
    );
}

function Picker({ label, list, id, choose, disabled }: {
    label: string; list: MediaDeviceInfo[]; id: string | undefined; choose: (id: string) => void; disabled: boolean;
}) {
    if (!list.length) return null;
    return (
        <label>
            {label}
            <select value={list.some((d) => d.deviceId === id) ? id : list[0]!.deviceId} disabled={disabled} onChange={(e) => choose(e.target.value)} className="rm-field">
                {list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
            </select>
        </label>
    );
}
