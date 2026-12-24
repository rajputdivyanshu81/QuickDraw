"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useUser } from "@clerk/nextjs";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { interviewRoomPath } from "@/lib/interview-labels";
import { InterviewApiError } from "@/lib/interviews-api";
import { forgetInviteToken, isInviteFinished, takeInviteToken, type InviteToken } from "@/lib/invite-token";
import { ErrorNote } from "./ErrorNote";

const storage = () => window.sessionStorage;

export function AcceptInvite() {
    const router = useRouter();
    const api = useInterviewsApi();
    const { isLoaded, isSignedIn } = useAuth();
    const { user } = useUser();
    const [invite, setInvite] = useState<InviteToken | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [finished, setFinished] = useState(false);

    useEffect(() => {
        const take = () => setInvite(takeInviteToken(window.location, window.history, storage));
        // Opening a second invite link in this tab changes only the part after #.
        const takeNew = () => {
            if (!window.location.hash) return;
            setError(null);
            setFinished(false);
            take();
        };
        take();
        window.addEventListener("hashchange", takeNew);
        return () => window.removeEventListener("hashchange", takeNew);
    }, []);

    const accept = async (token: string) => {
        setBusy(true);
        setError(null);
        try {
            const { roomId } = await api.acceptInvite(token);
            forgetInviteToken(storage);
            router.replace(interviewRoomPath(roomId));
        } catch (e) {
            setError(e);
            setBusy(false);
            if (e instanceof InterviewApiError && isInviteFinished(e.status)) {
                forgetInviteToken(storage);
                setFinished(true);
            }
        }
    };

    if (!invite || !isLoaded) return <p role="status" className="iv-empty">Checking your invite…</p>;

    if (invite.status !== "ready") {
        return (
            <>
                <h1>{invite.status === "broken" ? "This link is incomplete" : "No invite here"}</h1>
                <p className="iv-lead">
                    {invite.status === "broken"
                        ? "Part of the link is missing. Copy the whole link from your message and open it again."
                        : "Open the invite link you were sent. If that doesn't work, ask for a new one."}
                </p>
            </>
        );
    }

    if (finished) {
        return (
            <>
                <h1>You can't join with this link</h1>
                <ErrorNote error={error} />
                <p className="iv-lead">Ask the person who invited you for a new link. If you already joined, find it in <Link href="/interviews">your interviews</Link>.</p>
            </>
        );
    }

    return (
        <>
            <h1>You're invited to an interview</h1>
            <p className="iv-lead">It takes place in a private QuickDraw room with a shared board and notes. If you talk here too, your browser asks for your camera and microphone. The call may be recorded, and you see a mark while it is.</p>
            <p>A laptop is best, with Chrome or Edge.</p>
            {isSignedIn ? (
                <>
                    {user?.primaryEmailAddress && (
                        <p>You are logged in as <strong className="iv-email">{user.primaryEmailAddress.emailAddress}</strong>. This link works once, so join with the account you want to use.</p>
                    )}
                    {error !== null && <ErrorNote error={error} returnTo="/invite" />}
                    <button type="button" className="qd-btn" disabled={busy} onClick={() => accept(invite.token)}>
                        {busy ? "Joining…" : "Join the interview"}
                    </button>
                </>
            ) : (
                <>
                    <p>Log in or sign up first. We'll bring you back here to join.</p>
                    <div className="iv-row">
                        <Link href="/signin?redirect_url=%2Finvite" className="qd-btn">Log in</Link>
                        <Link href="/signup?redirect_url=%2Finvite" className="qd-btn qd-btn-quiet">Sign up</Link>
                    </div>
                </>
            )}
        </>
    );
}
