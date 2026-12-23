"use client";
import { Suspense } from "react";
import { Canvas } from "./Canvas";
import { useInterviewStatus } from "@/hooks/useInterviews";
import { useRoomSocket } from "@/hooks/useRoomSocket";

export function RoomCanvas({ roomId }: { roomId: string }) {
    const { error, socket, status, token, everLive } = useRoomSocket(roomId);
    // Asked for here, so it loads while the drawing server connects
    const interviewStatus = useInterviewStatus(roomId);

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