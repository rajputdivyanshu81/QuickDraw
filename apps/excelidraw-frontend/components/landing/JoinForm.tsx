"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCreateRoom } from "@/hooks/useCreateRoom";

/** Accepts a room id or a pasted room link. Returns null if it is neither. */
function parseRoomId(input: string) {
    const value = input.trim();
    const id = value.includes("/canvas/") ? value.split("/canvas/").pop()! : value;
    const clean = id.split(/[/?#]/)[0];
    return /^[\w-]+$/.test(clean) ? clean : null;
}

export default function JoinForm() {
    const router = useRouter();
    const { createRoom, isCreating, error } = useCreateRoom();
    const [roomLink, setRoomLink] = useState("");
    const [linkError, setLinkError] = useState<string | null>(null);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setLinkError(null);
        if (!roomLink.trim()) {
            createRoom();
            return;
        }
        const id = parseRoomId(roomLink);
        if (id) router.push(`/canvas/${id}`);
        else setLinkError("That doesn't look like a QuickDraw room link.");
    };

    const message = linkError || error;

    return (
        <>
            <form className="qd-join" onSubmit={handleSubmit}>
                <input
                    type="text"
                    aria-label="Room link (leave empty to create a new room)"
                    aria-describedby={message ? "join-error" : undefined}
                    placeholder="Have a room link? Paste it"
                    value={roomLink}
                    onChange={(e) => setRoomLink(e.target.value)}
                />
                <button type="submit" className="qd-btn" disabled={isCreating}>
                    {roomLink.trim() ? "Join room" : isCreating ? "Creating…" : "Create a room"}
                </button>
            </form>
            {message && <p id="join-error" role="alert" className="qd-error">{message}</p>}
        </>
    );
}
