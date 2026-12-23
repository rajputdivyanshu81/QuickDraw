"use client";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Canvas } from "./Canvas";
import { LogoMark } from "./landing/Logo";
import { Notice } from "./Notice";
import { useInterviewStatus } from "@/hooks/useInterviews";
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
    const { error, socket, status, token, everLive } = useRoomSocket(roomId);
    // Asked for here, so it loads while the drawing server connects
    const interviewStatus = useInterviewStatus(roomId);

    if (error) {
        return <Message><p role="alert" className="max-w-md">{error}</p><Link href="/" className="rm-btn">Back to the home page</Link></Message>;
    }
    if (!socket || !token || !everLive) {
        return <Message busy><p role="status">{status === "reconnecting" ? "Can't reach the drawing server. Still trying..." : "Opening the room..."}</p></Message>;
    }
    return (
        <Suspense fallback={<Message busy><p>Opening the room...</p></Message>}>
            {/* RoomSocket has everything the board, chat and voice use from a WebSocket */}
            <Canvas roomId={roomId} socket={socket as unknown as WebSocket} token={token} interviewStatus={interviewStatus} />
            {status === "reconnecting" && <Notice role="alert">Connection lost. Reconnecting... Keep this tab open so your drawing is saved.</Notice>}
        </Suspense>
    );
}
