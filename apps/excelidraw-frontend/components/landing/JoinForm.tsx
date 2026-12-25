"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { parseRoomLink } from "@/lib/interview-labels";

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
        // The name of an older board also works here
        const name = /^[\w-]+$/.exec(roomLink.trim())?.[0];
        const link = parseRoomLink(name && !/^\d+$/.test(name) ? `/canvas/${name}` : roomLink, window.location.origin);
        if ("path" in link) router.push(link.path);
        else setLinkError(link.problem);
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
