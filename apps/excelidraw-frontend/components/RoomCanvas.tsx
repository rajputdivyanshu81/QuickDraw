"use client";
import { useEffect, useState, Suspense } from "react";
import { useAuth } from "@clerk/nextjs";
import { Canvas } from "./Canvas";
import { useInterviewStatus } from "@/hooks/useInterviews";
import { WS_URL } from "@/config";
import { RoomSocket, type RoomSocketStatus } from "@/lib/room-socket";

export function RoomCanvas({ roomId }: { roomId: string }) {
    const { getToken, isLoaded, isSignedIn } = useAuth();
    const [error, setError] = useState<string | null>(null);
    const [socket, setSocket] = useState<RoomSocket | null>(null);
    const [status, setStatus] = useState<RoomSocketStatus>("connecting");
    const [token, setToken] = useState<string | null>(null);
    const [everLive, setEverLive] = useState(false);
    // Asked for here, so it loads while the drawing server connects
    const interviewStatus = useInterviewStatus(roomId);

    useEffect(() => {
        if (!isLoaded || !isSignedIn) return;

        const room = new RoomSocket(roomId, async () => {
            const authToken = await getToken({ skipCache: true });
            if (!authToken) throw new Error("No login token");
            setToken((current) => current ?? authToken);
            return `${WS_URL}?token=${authToken}`;
        });
        room.addEventListener("status", () => {
            setStatus(room.status);
            if (room.status === "live") setEverLive(true);
        });
        // Without this, someone refused entry would draw on a board that never saves.
        room.addEventListener("message", (event) => {
            const data = JSON.parse((event as MessageEvent).data);
            if (data.type !== "room_denied" && data.type !== "room_error") return;
            room.close();
            setError(data.type === "room_error"
                ? "Could not open this room. Reload to try again."
                : data.reason === "missing"
                    ? "This room does not exist. Check the link and try again."
                    : "This room is private. Ask the owner for an invite.");
        });
        setSocket(room);
        return () => room.close();
    }, [roomId, isLoaded, isSignedIn, getToken]);

    if (error) {
        return <div className="flex justify-center items-center h-screen bg-white text-red-500 font-semibold">{error}</div>;
    }

    if (!socket || !token || !everLive) {
        return (
            <div className="flex flex-col justify-center items-center h-screen bg-white text-gray-800">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mb-4"></div>
                <p className="text-lg" role="status">
                    {status === "reconnecting" ? "Can't reach the drawing server. Still trying..." : "Connecting to drawing server..."}
                </p>
            </div>
        );
    }
    return (
        <div className="h-screen w-screen overflow-hidden bg-[#121212]">
            {status === "reconnecting" && (
                <p role="alert" className="fixed top-3 left-1/2 -translate-x-1/2 z-[200] max-w-[90vw] rounded-lg bg-amber-950 border border-amber-700 px-4 py-2 text-sm text-amber-100 shadow-lg">
                    Connection lost. Reconnecting... Keep this tab open so your drawing is saved.
                </p>
            )}
            <Suspense fallback={
                <div className="flex flex-col justify-center items-center h-screen bg-[#121212] text-gray-200">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500 mb-4"></div>
                    <p className="text-lg">Initializing canvas workspace...</p>
                </div>
            }>
                {/* RoomSocket has everything the board, chat and voice use from a WebSocket */}
                <Canvas roomId={roomId} socket={socket as unknown as WebSocket} token={token} interviewStatus={interviewStatus} />
            </Suspense>
        </div>
    );
}