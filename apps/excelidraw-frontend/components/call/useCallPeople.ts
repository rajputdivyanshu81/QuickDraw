"use client";

import { useEffect, useState } from "react";
import { readPeople } from "./call-logic";

/** Who is in the room's call. The server learns it from this message, so it is also sent when not in the call. */
export function useCallPeople(roomId: string, socket: WebSocket, inCall: boolean) {
    const [people, setPeople] = useState<{ userId: string; name: string }[]>([]);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const next = readPeople(JSON.parse(event.data));
            if (next) setPeople(next);
        };
        socket.addEventListener("message", onMessage);
        return () => socket.removeEventListener("message", onMessage);
    }, [socket]);

    useEffect(() => {
        const tell = () => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "call_presence", roomId, inCall }));
        };
        tell();
        socket.addEventListener("open", tell); // after a reconnect
        return () => socket.removeEventListener("open", tell);
    }, [roomId, socket, inCall]);

    return people;
}
