"use client";

import { Video } from "lucide-react";
import { useRoomCall } from "./call-context";

/** The call in the room's rail. Opens the lobby, or brings the videos back. */
export function CallButton() {
    const { phase, people, recording, open } = useRoomCall();
    const inCall = phase === "in";
    const title = [
        inCall ? "You are in the video call" : "Video call",
        people > 0 && (people === 1 ? "1 person" : `${people} people`),
        inCall && recording && "recording",
    ].filter(Boolean).join(", ");
    return (
        <button type="button" title={title} aria-label={title} onClick={open} className={`rm-rail-item ${inCall && recording ? "!text-warn" : inCall ? "!text-live" : ""}`}>
            <Video aria-hidden="true" />
            {inCall && recording ? "Recording" : inCall ? "In call" : phase === "joining" ? "Joining" : "Call"}
            {people > 0 && <span className="rm-badge" aria-hidden="true">{people}</span>}
        </button>
    );
}
