"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useUser } from "@clerk/nextjs";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { InterviewApiError } from "@/lib/interviews-api";
import { TEAM_KEY, forgetInviteToken, takeInviteToken, type InviteToken } from "@/lib/invite-token";
import { teamPath } from "@/lib/teams";

const storage = () => window.sessionStorage;

export function AcceptTeamInvite() {
    const router = useRouter();
    const api = useInterviewsApi();
    const { isLoaded, isSignedIn } = useAuth();
    const { user } = useUser();
    const [invite, setInvite] = useState<InviteToken | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    /** They were in the team already, so the link still works for someone else. */
    const [ownTeam, setOwnTeam] = useState<number | null>(null);
    /** The link on the page now. An answer about an older one must not change anything. */
    const current = useRef<string | null>(null);

    useEffect(() => {
        const take = () => {
            setError(null);
            setOwnTeam(null);
            setBusy(false);
            const taken = takeInviteToken(window.location, window.history, storage, TEAM_KEY);
            current.current = taken.status === "ready" ? taken.token : null;
            setInvite(taken);
        };
        // Opening a second link in this tab changes only the part after #
        const takeNew = () => { if (window.location.hash) take(); };
        take();
        window.addEventListener("hashchange", takeNew);
        return () => window.removeEventListener("hashchange", takeNew);
    }, []);

    const accept = async (token: string) => {
        setBusy(true);
        setError(null);
        try {
            const { teamId, joined } = await api.acceptTeamInvite(token);
            if (current.current !== token) return;
            forgetInviteToken(storage, TEAM_KEY);
            if (joined) return router.replace(teamPath(teamId));
            setOwnTeam(teamId);
        } catch (e) {
            if (current.current !== token) return;
            setError(e);
            if (e instanceof InterviewApiError && e.status === 410) forgetInviteToken(storage, TEAM_KEY);
        }
        setBusy(false);
    };

    if (!invite || !isLoaded) return <p role="status" className="iv-empty">Checking your invite…</p>;
    if (invite.status !== "ready") {
        return (
            <>
                <h1>{invite.status === "broken" ? "This link is incomplete" : "No invite here"}</h1>
                <p className="iv-lead">
                    {invite.status === "broken"
                        ? "Part of the link is missing. Copy the whole link from your message and open it again."
                        : "Open the link you were sent. If that doesn't work, ask for a new one."}
                </p>
            </>
        );
    }
    if (ownTeam !== null) {
        return (
            <>
                <h1>You are in this team already</h1>
                <p className="iv-lead" role="status">Opening the link did not use it up. Send it to the person you want to invite.</p>
                <Link href={teamPath(ownTeam)} className="qd-btn">Open the team</Link>
            </>
        );
    }
    if (error instanceof InterviewApiError && error.status === 410) {
        return (
            <>
                <h1>You can&apos;t join with this link</h1>
                <ErrorNote error={error} />
                <p className="iv-lead">Ask an admin of the team for a new one. If you already joined, find it under <Link href="/interviews/team">Team</Link>.</p>
            </>
        );
    }

    return (
        <>
            <h1>You&apos;re invited to a team</h1>
            <p className="iv-lead">A team interviews together on QuickDraw. You will share its candidates and questions, and the others see your name.</p>
            {isSignedIn ? (
                <>
                    {user?.primaryEmailAddress && (
                        <p>You are logged in as <strong className="iv-email">{user.primaryEmailAddress.emailAddress}</strong>. This link works once, so join with the account you want to use.</p>
                    )}
                    {error !== null && <ErrorNote error={error} returnTo="/invite/team" />}
                    <button type="button" className="qd-btn" disabled={busy} onClick={() => accept(invite.token)}>{busy ? "Joining…" : "Join the team"}</button>
                </>
            ) : (
                <>
                    <p>Log in or sign up first. We&apos;ll bring you back here to join.</p>
                    <div className="iv-row">
                        <Link href="/signin?redirect_url=%2Finvite%2Fteam" className="qd-btn">Log in</Link>
                        <Link href="/signup?redirect_url=%2Finvite%2Fteam" className="qd-btn qd-btn-quiet">Sign up</Link>
                    </div>
                </>
            )}
        </>
    );
}
