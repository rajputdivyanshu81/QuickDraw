"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RECORDING_DAYS, type Recording, type RecordingList as Recorded } from "@repo/common/call";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import { InterviewApiError, errorMessage } from "@/lib/interviews-api";
import { lengthLabel } from "@/lib/schedule";
import { Switch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";

function useRecordings(roomId?: string, linkKey?: string) {
    const api = useInterviewsApi();
    const loaded = useLoad(useCallback(() => api.recordings(roomId, linkKey), [api, roomId, linkKey]));
    useRefresh(loaded.reload, loaded.data?.processing.length ? 20_000 : null);
    return loaded;
}
type Loaded = ReturnType<typeof useRecordings>;

/** The server has no video service, so there is nothing to show and nothing to try again. */
const isOff = (error: unknown) => error instanceof InterviewApiError && error.status === 501;

/** The page with the recordings of one room. Someone who is not in the room sees only those of the call the key is for. */
const roomPath = (roomId: number | string, key?: string) => `/interviews/recordings?room=${roomId}${key ? `&key=${encodeURIComponent(key)}` : ""}`;

/** Everything this person may watch, or only one room when the address names it. */
export function Recordings() {
    const params = useSearchParams();
    const room = params.get("room");
    const roomId = room && /^\d{1,10}$/.test(room) ? room : undefined;
    const linkKey = (roomId && params.get("key")) || undefined;
    const path = roomId ? roomPath(roomId, linkKey) : "/interviews/recordings";
    const recordings = useRecordings(roomId, linkKey);
    const { data, error, reload } = recordings;
    return (
        <>
            <h1>Recordings</h1>
            <p className="iv-lead">Each one is kept for {RECORDING_DAYS} days. Download those you want to keep longer.</p>
            {roomId && <p><Link className="iv-link" href="/interviews/recordings">See all your recordings</Link></p>}
            {!data && error === null && <p role="status" className="iv-empty">Looking for recordings…</p>}
            {error !== null && (isOff(error) ? <p className="iv-empty">{errorMessage(error)}</p> : <ErrorNote error={error} onRetry={reload} returnTo={path} />)}
            {data && (
                <>
                    <Incomplete recordings={recordings} />
                    {data.recordings.length === 0 && data.processing.length === 0 && !data.incomplete && (
                        <p className="iv-empty">{roomId
                            ? "There is nothing here for you. The recording may not be shared, or its time is over."
                            : "No recordings yet. The host can record from the call in a room. The video shows up here a few minutes after the recording stops."}</p>
                    )}
                    {byRoom(data).map(({ roomId, title }) => (
                        <section key={roomId} aria-labelledby={`iv-recordings-${roomId}`} className="iv-section">
                            <h2 id={`iv-recordings-${roomId}`}>{title}</h2>
                            <RecordingList recordings={recordings} roomId={roomId} linkKey={linkKey} returnTo={path} />
                        </section>
                    ))}
                </>
            )}
        </>
    );
}

/** The recordings of one interview, on its own page. Nothing at all when there is nothing to say. */
export function RoomRecordings({ roomId, always }: {
    roomId: string;
    /** Also says so when there are none. For the people who can record. */
    always: boolean;
}) {
    const recordings = useRecordings(roomId);
    const { data, error, reload } = recordings;
    const count = data ? data.recordings.length + data.processing.length : 0;
    if (isOff(error) || (!data && error === null) || (!always && count === 0)) return null;
    return (
        <section aria-labelledby="iv-recordings-title" className="iv-screen">
            <h2 id="iv-recordings-title">Recordings</h2>
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={`/interviews/${roomId}`} />}
            {data && <Incomplete recordings={recordings} />}
            {data && count === 0 && !data.incomplete && <p className="iv-empty">Nothing recorded yet. You can record from the call in the room.</p>}
            <RecordingList recordings={recordings} roomId={Number(roomId)} returnTo={`/interviews/${roomId}`} />
        </section>
    );
}

/** Newest first, as the server sends them. One that is still being prepared is the newest of all. */
function byRoom({ recordings, processing }: Recorded) {
    return [...new Map([...processing, ...recordings].map(({ roomId, title }) => [roomId, { roomId, title }])).values()];
}

function Incomplete({ recordings: { data, reload } }: { recordings: Loaded }) {
    if (!data?.incomplete) return null;
    return (
        <p role="status" className="iv-hint iv-row iv-again">
            <span>The video service did not answer for every call, so some recordings may be missing.</span>
            <button type="button" className="iv-link" onClick={reload}>Try again</button>
        </p>
    );
}

function RecordingList({ recordings: { data, setData, reload }, roomId, linkKey, returnTo }: {
    recordings: Loaded;
    roomId: number;
    /** From the address, for someone who is not in the room */
    linkKey?: string;
    returnTo: string;
}) {
    const change = (id: number, changed: Recording | null) => setData((current) => current && {
        ...current, recordings: current.recordings.flatMap((r) => (r.id !== id ? [r] : changed ? [changed] : [])),
    });
    const preparing = data?.processing.filter((p) => p.roomId === roomId) ?? [];
    const ready = data?.recordings.filter((r) => r.roomId === roomId) ?? [];
    if (preparing.length + ready.length === 0) return null;
    return (
        <ul className="iv-list">
            {preparing.map((p) => (
                <li key={p.startedAt}>
                    <span><strong>{formatDate(p.startedAt)}</strong><small>Still being prepared. This takes a few minutes after the recording stops.</small></span>
                </li>
            ))}
            {ready.map((r) => <Item key={r.id} recording={r} onChange={(changed) => change(r.id, changed)} reload={reload} linkKey={linkKey} returnTo={returnTo} />)}
        </ul>
    );
}

/** Someone in an ordinary room is not a member of it, so their own list cannot show the recording. */
function CopyLink({ recording }: { recording: Recording }) {
    const url = new URL(roomPath(recording.roomId, recording.key), window.location.origin).href;
    const [state, setState] = useState<"copied" | "blocked" | null>(null);
    if (state === "blocked") return <input className="iv-input" readOnly autoFocus value={url} aria-label="Link to the shared recordings" onFocus={(e) => e.target.select()} />;
    return (
        <button type="button" className="iv-link" onClick={() => navigator.clipboard.writeText(url).then(() => setState("copied"), () => setState("blocked"))}>
            {state === "copied" ? "Link copied" : "Copy link"}
        </button>
    );
}

type Doing = "watch" | "download" | "share" | "delete";

function Item({ recording, onChange, reload, linkKey, returnTo }: {
    recording: Recording; onChange: (changed: Recording | null) => void; reload: () => Promise<unknown>; linkKey?: string; returnTo: string;
}) {
    const api = useInterviewsApi();
    const { id, startedAt, endedAt, keptUntil, canManage, shared = false, audience } = recording;
    const [doing, setDoing] = useState<Doing | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [confirming, setConfirming] = useState(false);
    const [video, setVideo] = useState<string | null>(null);
    /** A link to press, for when the browser did not let us open the file */
    const [file, setFile] = useState<string | null>(null);
    const when = formatDate(startedAt);
    const getLink = async () => (await api.recordingLink(id, linkKey)).url;

    const run = async (what: Doing, work: () => Promise<void>) => {
        setDoing(what);
        setError(null);
        try {
            await work();
        } catch (e) {
            setError(e);
        } finally {
            setDoing(null);
        }
    };
    const watch = () => run("watch", async () => setVideo(await getLink()));
    const download = () => {
        // Opened before asking for the link. After it, the browser would block the tab.
        const tab = window.open("", "_blank");
        if (tab) tab.opener = null;
        void run("download", async () => {
            try {
                const url = await getLink();
                if (tab && !tab.closed) tab.location.href = url;
                else setFile(url);
            } catch (e) {
                tab?.close();
                throw e;
            }
        });
    };
    const share = (wanted: boolean) => run("share", async () => onChange((await api.shareRecording(id, wanted)).recording));
    const remove = () => run("delete", async () => {
        try {
            await api.deleteRecording(id);
            onChange(null);
        } catch (e) {
            // It may be gone already, or deleted although no answer arrived
            await reload();
            throw e;
        }
    });

    return (
        <li className="iv-recording">
            <div>
                <strong>{when}</strong>
                <small>{lengthLabel(Date.parse(endedAt) - Date.parse(startedAt))}. Kept until {formatDate(keptUntil)}.</small>
            </div>
            <div className="iv-row">
                {video
                    ? <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" onClick={() => setVideo(null)}>Close video</button>
                    : <button type="button" className="qd-btn qd-btn-small" disabled={doing !== null} aria-label={`Watch the recording of ${when}`} onClick={watch}>{doing === "watch" ? "Opening…" : "Watch"}</button>}
                <button type="button" className="qd-btn qd-btn-quiet qd-btn-small" disabled={doing !== null} aria-label={`Download the recording of ${when}`} onClick={download}>{doing === "download" ? "Opening…" : "Download"}</button>
            </div>
            {file && <p role="status" className="iv-hint">Your browser blocked the download. <a href={file} target="_blank" rel="noopener noreferrer" onClick={() => setFile(null)}>Open the file here.</a></p>}
            {error !== null && <ErrorNote error={error} returnTo={returnTo} />}
            {video && <Player url={video} label={`Recording of ${when}`} renew={getLink} returnTo={returnTo} />}
            {canManage && (
                <div className="iv-sharing">
                    <Switch label={audience === "room" ? "Share with the room" : "Share with the candidate"} description={audience === "room" ? "Everyone who is signed in and has the link can watch and download it." : "They find it under Recordings, and can watch and download it."} checked={shared} disabled={doing !== null} onChange={share} />
                    {shared && <CopyLink recording={recording} />}
                    {confirming
                        ? (
                            <span className="iv-row">
                                <span>Delete it for everyone? This cannot be undone.</span>
                                <button type="button" className="iv-link" autoFocus disabled={doing !== null} onClick={remove}>{doing === "delete" ? "Deleting…" : "Yes, delete it"}</button>
                                <button type="button" className="iv-link" disabled={doing !== null} onClick={() => setConfirming(false)}>Keep it</button>
                            </span>
                        )
                        : <button type="button" className="iv-link" aria-label={`Delete the recording of ${when}`} onClick={() => setConfirming(true)}>Delete</button>}
                </div>
            )}
        </li>
    );
}

/** The link stops working after a while. Then this asks for a new one and carries on from the same moment. */
function Player({ url, label, renew, returnTo }: { url: string; label: string; renew: () => Promise<string>; returnTo: string }) {
    const [source, setSource] = useState({ url, from: 0, n: 0 });
    const [failed, setFailed] = useState<unknown>(null);
    /** Where it stopped last time. Failing there again means that a new link does not help. */
    const stoppedAt = useRef<number | null>(null);

    const renewAt = async (at: number) => {
        stoppedAt.current = at;
        try {
            const next = await renew();
            setFailed(null);
            setSource(({ n }) => ({ url: next, from: at, n: n + 1 }));
        } catch (e) {
            setFailed(e);
        }
    };

    if (failed !== null) {
        return <ErrorNote error={failed} onRetry={() => { setFailed(null); void renewAt(stoppedAt.current ?? 0); }} returnTo={returnTo} />;
    }
    return (
        <video
            // Loads again even if the new link looks the same
            key={source.n}
            className="iv-video"
            src={source.url}
            aria-label={label}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={(e) => { if (source.from) e.currentTarget.currentTime = source.from; }}
            onTimeUpdate={(e) => { if (stoppedAt.current !== null && e.currentTarget.currentTime > stoppedAt.current + 1) stoppedAt.current = null; }}
            onError={(e) => {
                const at = e.currentTarget.currentTime || source.from;
                if (stoppedAt.current === null) void renewAt(at);
                else setFailed(new InterviewApiError(0, "The video cannot be played here. Try again, or download it."));
            }}
        />
    );
}
