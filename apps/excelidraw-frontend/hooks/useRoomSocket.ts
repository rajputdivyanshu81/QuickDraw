"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import type { RoomAccessMessage } from "@repo/common/share";
import { WS_URL } from "@/config";
import { RoomSocket, type RoomSocketStatus, type SaveTrouble } from "@/lib/room-socket";
import { ASLEEP_AFTER_MS, wakeBackends } from "@/lib/wake-backends";

/** The live connection to a room. `error` is set when the server does not let this person in. */
export function useRoomSocket(roomId: string) {
    /** The interview is over. Then there is still a page with what was shared. */
    const [finished, setFinished] = useState(false);
    const { getToken, isLoaded, isSignedIn } = useAuth();
    const [error, setError] = useState<string | null>(null);
    const [socket, setSocket] = useState<RoomSocket | null>(null);
    const [status, setStatus] = useState<RoomSocketStatus>("connecting");
    /** Whether the last changes are saved. null: they are, or will be in a moment. */
    const [trouble, setTrouble] = useState<SaveTrouble | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [everLive, setEverLive] = useState(false);
    /** What this person may do here. The server says it on joining and again when it changes. */
    const [access, setAccess] = useState<RoomAccessMessage | null>(null);
    /** Why the first connection takes long. null: it does not, or the server did answer. */
    const [server, setServer] = useState<"waking" | "unreachable" | null>(null);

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
        room.addEventListener("saving", () => setTrouble(room.trouble));
        const warn = (e: BeforeUnloadEvent) => { if (room.hasUnsaved) e.preventDefault(); };
        window.addEventListener("beforeunload", warn);
        // Without this, someone refused entry would draw on a board that never saves.
        let inside = false;
        room.addEventListener("message", (event) => {
            const data = JSON.parse((event as MessageEvent).data);
            if (data.type === "room_access") {
                inside = true;
                setAccess({ id: data.id, role: data.role, canEdit: data.canEdit });
                return;
            }
            // The database is away, not the room. Closing it would lose what is not saved yet.
            if (data.type === "room_error" && inside) return room.reconnect();
            if (data.type !== "room_denied" && data.type !== "room_error") return;
            room.close();
            setFinished(data.reason === "finished");
            setError(data.type === "room_error"
                ? "Could not open this room. Reload to try again."
                : data.reason === "finished"
                    ? "This interview is finished, so you cannot open its room any more."
                    : data.reason === "account"
                    ? "This account was deleted."
                    : data.reason === "deleted"
                    ? "This board was deleted by its owner."
                    : data.reason === "missing"
                        ? "This room does not exist. Check the link and try again."
                        : inside
                            ? "You can't open this room any more. Its owner changed who may be in it."
                            : "This room is private. Ask its owner for the link or an invite.");
        });
        setSocket(room);

        // Beside the connection, not before it, so nobody waits for this
        const slow = setTimeout(() => { if (navigator.onLine) setServer("waking"); }, ASLEEP_AFTER_MS);
        void wakeBackends().ws.then((awake) => {
            clearTimeout(slow);
            if (room.status === "closed") return;
            setServer(awake ? null : "unreachable");
            if (awake) room.retryNow();
        });
        return () => {
            clearTimeout(slow);
            window.removeEventListener("beforeunload", warn);
            room.close();
        };
    }, [roomId, isLoaded, isSignedIn, getToken]);

    return { error, finished, socket, status, trouble, token, everLive, server, access };
}

const SETTLE_MS = 2000;
const GIVE_UP_MS = 10_000;

/**
 * Closes the room in every window of someone who was just removed. The pages outside
 * the room have no connection of their own, so this opens one for a moment.
 */
export function closeRoomFor(roomId: string, userId: string, getToken: GetToken): Promise<boolean> {
    return tellRoom(roomId, { type: "member_removed", userId }, getToken);
}

/** Closes a board that was just deleted for everyone who still has it open. */
export const closeDeletedRoom = (roomId: string, getToken: GetToken) => tellRoom(roomId, { type: "room_deleted" }, getToken);

type GetToken = () => Promise<string | null>;

function tellRoom(roomId: string, message: { type: string; userId?: string }, getToken: GetToken): Promise<boolean> {
    return new Promise((resolve) => {
        const room = new RoomSocket(roomId, async () => {
            const token = await getToken();
            if (!token) throw new Error("No login token");
            return `${WS_URL}?token=${token}`;
        });
        const finish = (sent: boolean) => {
            clearTimeout(giveUp);
            room.close();
            resolve(sent);
        };
        const giveUp = setTimeout(() => finish(false), GIVE_UP_MS);
        room.addEventListener("open", () => {
            room.send(JSON.stringify({ ...message, roomId }));
            setTimeout(() => finish(true), SETTLE_MS);
        });
    });
}
