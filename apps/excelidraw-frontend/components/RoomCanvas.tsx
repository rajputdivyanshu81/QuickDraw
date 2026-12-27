"use client";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { CallRoom } from "./call/CallRoom";
import { Canvas } from "./Canvas";
import { LogoMark } from "./landing/Logo";
import { Notice } from "./Notice";
import { useInterviewsApi, useInterviewStatus } from "@/hooks/useInterviews";
import { useRoomSocket } from "@/hooks/useRoomSocket";
import { errorMessage, InterviewApiError } from "@/lib/interviews-api";
import { forgetShareKey, readShareKey, takeShareKey, type ShareKey } from "@/lib/share-link";
import { ASLEEP_AFTER_MS, wakeBackends, WAKING_TEXT } from "@/lib/wake-backends";

/** Instead of the room, while it loads or when it cannot open. */
function Message({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
    return (
        <main className="flex h-dvh max-h-full flex-col items-center justify-center gap-5 p-6 text-center text-lg">
            <span className={busy ? "motion-safe:animate-pulse" : ""}><LogoMark size={64} /></span>
            {children}
        </main>
    );
}

const storage = () => window.sessionStorage;
const Home = () => <Link href="/" className="rm-btn">Back to the home page</Link>;

/** Uses the key of a link before the room opens, so that whoever may be there is a member by then. */
export function RoomCanvas({ roomId }: { roomId: string }) {
    const { isLoaded, isSignedIn } = useAuth();
    const api = useInterviewsApi();
    const [share, setShare] = useState<ShareKey | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [slow, setSlow] = useState(false);

    useEffect(() => {
        setShare(takeShareKey(roomId, window.location, window.history, storage));
        // Opening another link to this board in this tab changes only the part after #
        const again = () => { if (readShareKey(window.location.hash).status !== "none") window.location.reload(); };
        window.addEventListener("hashchange", again);
        return () => window.removeEventListener("hashchange", again);
    }, [roomId]);

    const key = share?.status === "ready" ? share.key : null;
    const join = useCallback(async () => {
        if (!key) return;
        setError(null);
        try {
            await api.joinBoard(roomId, key);
        } catch (e) {
            // The same link will not work later either
            if (e instanceof InterviewApiError && !e.retryable) forgetShareKey(roomId, storage);
            setError(e);
            return;
        }
        forgetShareKey(roomId, storage);
        setShare({ status: "none" });
    }, [api, key, roomId]);

    const signedOut = isLoaded && !isSignedIn;
    useEffect(() => {
        if (!share || !isLoaded) return;
        if (signedOut) window.location.replace(`/signin?redirect_url=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        else void join();
    }, [share, isLoaded, signedOut, join]);
    useEffect(() => {
        if (!key) return;
        const timer = setTimeout(() => setSlow(true), ASLEEP_AFTER_MS);
        void wakeBackends().http.then(() => { clearTimeout(timer); setSlow(false); });
        return () => clearTimeout(timer);
    }, [key]);

    if (error !== null) {
        const again = error instanceof InterviewApiError && error.retryable;
        return (
            <Message>
                <p role="alert" className="max-w-md">{errorMessage(error)}</p>
                {again ? <button type="button" onClick={() => void join()} className="rm-btn">Try again</button> : <Home />}
            </Message>
        );
    }
    if (!share || signedOut || key) return <Message busy><p role="status" className="max-w-md">{signedOut ? "Taking you to the login page..." : slow ? WAKING_TEXT : "Opening the room..."}</p></Message>;
    return <OpenRoom roomId={roomId} brokenLink={share.status === "broken"} />;
}

function OpenRoom({ roomId, brokenLink }: { roomId: string; brokenLink: boolean }) {
    const { error, finished, socket, status, trouble, token, everLive, server, access } = useRoomSocket(roomId);
    // Asked for here, so it loads while the drawing server connects
    const interviewStatus = useInterviewStatus(roomId);
    const api = useInterviewsApi();

    const refused = error && (
        <Message>
            <p role="alert" className="max-w-md">{brokenLink && !access ? "This link is incomplete. Copy the whole link from your message and open it again." : error}</p>
            {finished
                ? <Link href={`/interviews/${encodeURIComponent(roomId)}`} className="rm-btn">See what was shared with you</Link>
                : <Home />}
        </Message>
    );
    // Only the board closes for someone who was inside when the interview ended. Their call goes on.
    if (refused && !(finished && everLive)) return refused;
    if (!socket || !token || !everLive) {
        return <Message busy><p role="status" className="max-w-md">{server === "waking"
            ? WAKING_TEXT
            : server === "unreachable" || status === "reconnecting" ? "Can't reach the drawing server. Still trying..." : "Opening the room..."}</p></Message>;
    }
    // RoomSocket has everything the board, chat and call use from a WebSocket
    const live = socket as unknown as WebSocket;
    return (
        <CallRoom
            roomId={roomId}
            api={api}
            socket={live}
            status={interviewStatus}
            closed={refused || null}
            loading={(openBoard) => (
                <Message busy>
                    <p role="status">{openBoard ? "This takes longer than usual." : "Opening the room..."}</p>
                    {openBoard && <button type="button" onClick={openBoard} className="rm-btn">Open the board now</button>}
                </Message>
            )}
            reconnecting={status === "reconnecting"
                ? <Notice role="alert">Connection lost. Reconnecting... Keep this tab open so your drawing is saved.</Notice>
                : trouble && <Notice role="alert">{trouble === "late"
                    ? "Your last changes are not saved yet. Keep this tab open, we keep trying."
                    : "Your last change could not be saved. Reload the page to see what is saved."}</Notice>}
        >
            {/* Inside the call, so that waiting for the board cannot hide the videos */}
            <Suspense fallback={<Message busy><p>Opening the room...</p></Message>}>
                <Canvas roomId={roomId} socket={live} token={token} interviewStatus={interviewStatus} access={access} />
            </Suspense>
        </CallRoom>
    );
}
