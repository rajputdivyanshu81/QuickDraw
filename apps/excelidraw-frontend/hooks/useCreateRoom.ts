"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import axios from "axios";
import { HTTP_BACKEND } from "@/config";
import { dsaRoomPath } from "@/lib/dsa-progress";
import { useInterviewsApi, writeCache } from "./useInterviews";

interface CreateRoomOptions {
    prefix?: "room" | "hld" | "lld" | "dsa";
    problemId?: string;
    /** The name in My boards. */
    title?: string;
}

/** The backend only accepts room names of 3 to 20 characters, and they must be unique. */
function uniqueRoomName(prefix: string) {
    const random = Math.random().toString(36).slice(2, 6);
    return `${prefix}-${Date.now().toString(36)}${random}`.slice(0, 20);
}

/** Creates a room and opens it. Signed-out visitors go to sign-up instead. */
export function useCreateRoom() {
    const router = useRouter();
    const api = useInterviewsApi();
    const { getToken, isLoaded, isSignedIn, userId } = useAuth();
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const createRoom = useCallback(async ({ prefix = "room", problemId, title }: CreateRoomOptions = {}) => {
        if (!isLoaded) {
            setError("Still checking your login. Try again in a moment.");
            return;
        }
        if (!isSignedIn) {
            router.push("/signup");
            return;
        }

        setIsCreating(true);
        setError(null);
        try {
            const token = await getToken();
            if (prefix === "lld" && problemId) {
                // Has a brief, stages and code. The AI interviewer stays off until it is started in the room.
                const res = await axios.post(
                    `${HTTP_BACKEND}/interviews`,
                    { mode: "solo", track: "LLD", problemId },
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                const { interview } = res.data;
                writeCache(`interview:${interview.roomId}:${userId}`, interview);
                router.push(`/canvas/${interview.roomId}`);
                return;
            }
            const res = await axios.post(
                `${HTTP_BACKEND}/room`,
                { name: uniqueRoomName(prefix) },
                { headers: { Authorization: token } }
            );
            // Validation failures come back as a 200 without a roomId.
            if (!res.data?.roomId) throw new Error(res.data?.message || "No room id returned");

            if (prefix === "dsa" && problemId) {
                const { roomId } = res.data;
                // Without these the board still works, and the first Submit saves it too
                await Promise.allSettled([api.saveDsaProgress(problemId, { room: String(roomId) }), title && api.renameBoard(roomId, title)]);
                router.push(dsaRoomPath(roomId, problemId));
                return;
            }

            const query = problemId ? `?screen=hld&problemId=${encodeURIComponent(problemId)}` : "";
            router.push(`/canvas/${res.data.roomId}${query}`);
        } catch (e) {
            console.error("Failed to create room", e);
            setError("We couldn't create your room. Check your connection and try again.");
        } finally {
            setIsCreating(false);
        }
    }, [api, getToken, isLoaded, isSignedIn, router, userId]);

    return { createRoom, isCreating, error };
}
