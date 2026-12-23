"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { closeRoomFor } from "@/hooks/useRoomSocket";
import { ROLE_LABELS } from "@/lib/interview-labels";
import type { Member, Role } from "@/lib/interviews-api";
import { ErrorNote } from "./ErrorNote";

/** Who is in the interview. Removing someone closes the room for them at once. */
export function People({ roomId, role, members, onRemoved }: {
    roomId: string;
    /** The role of the person looking at this. */
    role: Role;
    members: Member[];
    onRemoved: () => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    const { userId, getToken } = useAuth();
    const [confirming, setConfirming] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [message, setMessage] = useState("");

    // The server decides. This only hides buttons that would not work.
    const canRemove = (member: Member) =>
        member.role === "CANDIDATE" || (role === "OWNER" && member.role === "INTERVIEWER");

    const remove = async (member: Member) => {
        const name = member.name ?? "This person";
        setBusy(true);
        setError(null);
        setMessage("");
        try {
            await api.removeMember(roomId, member.userId);
            const closed = await closeRoomFor(roomId, member.userId, () => getToken({ skipCache: true }));
            setMessage(closed
                ? `${name} was removed. Create a new link to let them back in.`
                : `${name} was removed, but may still see the room until they reload it.`);
        } catch (e) {
            setError(e);
        }
        await onRemoved();
        setConfirming(null);
        setBusy(false);
    };

    return (
        <>
            <ul className="iv-list">
                {members.map((member) => (
                    <li key={member.userId}>
                        <span>
                            {member.name ?? "No name"}{member.userId === userId && " (you)"}
                            <small>{ROLE_LABELS[member.role]}</small>
                        </span>
                        {canRemove(member) && (confirming === member.userId
                            ? (
                                <span className="iv-row">
                                    <button type="button" className="iv-link" autoFocus disabled={busy} onClick={() => remove(member)}>
                                        {busy ? "Removing…" : "Yes, remove"}
                                    </button>
                                    <button type="button" className="iv-link" disabled={busy} onClick={() => setConfirming(null)}>Keep</button>
                                </span>
                            )
                            : (
                                <button type="button" className="iv-link" disabled={busy} aria-label={`Remove ${member.name ?? "this person"}`} onClick={() => setConfirming(member.userId)}>
                                    Remove
                                </button>
                            ))}
                    </li>
                ))}
            </ul>
            <p role="status" className="iv-hint">{message}</p>
            {error !== null && <ErrorNote error={error} />}
        </>
    );
}
