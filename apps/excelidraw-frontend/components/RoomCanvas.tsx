"use client";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { CallRoom } from "./call/CallRoom";
import { Canvas } from "./Canvas";
import { LogoMark } from "./landing/Logo";
import { Notice } from "./Notice";
import { useInterviewsApi, useInterviewStatus } from "@/hooks/useInterviews";
import { useRoomSocket } from "@/hooks/useRoomSocket";

/** Instead of the room, while it loads or when it cannot open. */
function Message({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
    return (
        <main className="flex h-dvh flex-col items-center justify-center gap-5 p-6 text-center text-lg">
            <span className={busy ? "motion-safe:animate-pulse" : ""}><LogoMark size={64} /></span>
            {children}
        </main>
    );
}

export function RoomCanvas({ roomId }: { roomId: string }) {
    const { error, finished, socket, status, token, everLive, server } = useRoomSocket(roomId);
    // Asked for here, so it loads while the drawing server connects
    const interviewStatus = useInterviewStatus(roomId);
    const api = useInterviewsApi();

    if (error) {
        return (
            <Message>
                <p role="alert" className="max-w-md">{error}</p>
                {finished
                    ? <Link href={`/interviews/${encodeURIComponent(roomId)}`} className="rm-btn">See what was shared with you</Link>
                    : <Link href="/" className="rm-btn">Back to the home page</Link>}
            </Message>
        );
    }
    if (!socket || !token || !everLive) {
        return <Message busy><p role="status" className="max-w-md">{server === "waking"
            ? "The server was asleep and is waking up. This can take a minute."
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
            loading={(openBoard) => (
                <Message busy>
                    <p role="status">{openBoard ? "This takes longer than usual." : "Opening the room..."}</p>
                    {openBoard && <button type="button" onClick={openBoard} className="rm-btn">Open the board now</button>}
                </Message>
            )}
            reconnecting={status === "reconnecting" && <Notice role="alert">Connection lost. Reconnecting... Keep this tab open so your drawing is saved.</Notice>}
        >
            {/* Inside the call, so that waiting for the board cannot hide the videos */}
            <Suspense fallback={<Message busy><p>Opening the room...</p></Message>}>
                <Canvas roomId={roomId} socket={live} token={token} interviewStatus={interviewStatus} />
            </Suspense>
        </CallRoom>
    );
}
