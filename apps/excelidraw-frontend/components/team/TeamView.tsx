"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import type { Team, TeamPage, TeamPerson } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { useTeams } from "@/hooks/useTeams";
import { TEAM_ROLE_LABELS, candidatesPath, teamPath } from "@/lib/teams";
import { NewTeam } from "./NewTeam";
import { TeamInvites } from "./TeamInvites";
import { TeamSwitch } from "./TeamSwitch";

const PATH = "/interviews/team";

export function TeamView() {
    const router = useRouter();
    const { teams, team, error, reload } = useTeams();
    const [making, setMaking] = useState(false);

    const onMade = async ({ id }: Team) => {
        await reload();
        setMaking(false);
        router.push(teamPath(id));
    };

    if (!teams || !team) {
        return (
            <>
                <h1>Team</h1>
                {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={PATH} />}
                {!teams && error === null && <p role="status" className="iv-empty">Loading your teams…</p>}
                {teams && (
                    <>
                        <p className="iv-lead">
                            Interview together. A team shares its candidates and questions, and keeps every round of a candidate on one page.
                            You don&apos;t need a team to hold an interview.
                        </p>
                        <NewTeam onMade={onMade} />
                        <p className="iv-lead iv-again">Does your company have a team already? Ask one of its admins to invite you.</p>
                    </>
                )}
            </>
        );
    }
    return (
        <>
            <TeamSwitch teams={teams} team={team} pathOf={teamPath} />
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={PATH} />}
            <OneTeam key={team.id} teamId={team.id} name={team.name} onChanged={reload} />
            <section className="iv-section" aria-label="Another team">
                {making
                    ? <NewTeam onMade={onMade} onClose={() => setMaking(false)} />
                    : <button type="button" className="iv-link" onClick={() => setMaking(true)}>Make another team</button>}
            </section>
        </>
    );
}

function OneTeam({ teamId, name, onChanged }: { teamId: number; name: string; onChanged: () => Promise<unknown> }) {
    const api = useInterviewsApi();
    const { data, setData, error, reload } = useLoad(useCallback(() => api.team(teamId), [api, teamId]));
    const [renaming, setRenaming] = useState(false);
    useRefresh(reload, null);
    const isAdmin = data?.team.role === "ADMIN";

    return (
        <>
            <div className="iv-title">
                <div>
                    <h1>{data?.team.name ?? name}</h1>
                    <p className="iv-lead">
                        {isAdmin ? "You are an admin. You manage people, see the scores of every round and decide about candidates."
                            : data ? "You are a member. You interview, and see the scores of the rounds you were in." : ""}
                    </p>
                </div>
                <div className="iv-row iv-actions">
                    {isAdmin && !renaming && <button type="button" className="iv-link" onClick={() => setRenaming(true)}>Rename</button>}
                    <Link href={candidatesPath(teamId)} className="qd-btn">Candidates</Link>
                </div>
            </div>
            {renaming && data && (
                <Rename page={data} onClose={() => setRenaming(false)} onSaved={(page) => { setData(page); setRenaming(false); return onChanged(); }} />
            )}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={teamPath(teamId)} />}
            {!data && error === null && <p role="status" className="iv-empty">Loading the team…</p>}
            {data && (
                <div className={`iv-section ${isAdmin ? "iv-columns" : ""}`}>
                    <People page={data} setPage={setData} reload={reload} onChanged={onChanged} />
                    {isAdmin && <TeamInvites teamId={teamId} invites={data.invites ?? []} canEmail={!!data.canEmail} onChanged={reload} />}
                </div>
            )}
        </>
    );
}

function Rename({ page: { team }, onSaved, onClose }: { page: TeamPage; onSaved: (page: TeamPage) => unknown; onClose: () => void }) {
    const api = useInterviewsApi();
    const [name, setName] = useState(team.name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const save = async (e: FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(null);
        try {
            await onSaved(await api.renameTeam(team.id, name));
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <form className="iv-form tm-narrow" onSubmit={save}>
            <div>
                <label className="iv-label" htmlFor="tm-rename">New name</label>
                <input id="tm-rename" className="iv-input" required maxLength={80} autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {error !== null && <ErrorNote error={error} returnTo={teamPath(team.id)} />}
            <div className="iv-row">
                <button type="submit" className="qd-btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                <button type="button" className="iv-link" disabled={busy} onClick={onClose}>Cancel</button>
            </div>
        </form>
    );
}

function People({ page: { team, members }, setPage, reload, onChanged }: {
    page: TeamPage;
    setPage: (page: TeamPage) => void;
    reload: () => Promise<unknown>;
    onChanged: () => Promise<unknown>;
}) {
    const api = useInterviewsApi();
    const router = useRouter();
    const { userId } = useAuth();
    /** `isAlone` is what they were told. The page can learn something new while they read. */
    const [confirming, setConfirming] = useState<{ userId: string; isAlone: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [message, setMessage] = useState("");
    const isAdmin = team.role === "ADMIN";

    const run = async (work: () => Promise<string>) => {
        setBusy(true);
        setError(null);
        setMessage("");
        try {
            setMessage(await work());
        } catch (e) {
            setError(e);
            // Often because somebody else changed the team
            await reload();
        }
        setConfirming(null);
        setBusy(false);
    };

    const changeRole = ({ userId, name, role }: TeamPerson) => run(async () => {
        const next = role === "ADMIN" ? "MEMBER" : "ADMIN";
        setPage(await api.changeTeamRole(team.id, userId, next));
        return `${name} is now ${next === "ADMIN" ? "an admin" : "a member"}.`;
    });
    const remove = ({ userId: who, name }: TeamPerson, isAlone: boolean) => run(async () => {
        await api.leaveTeam(team.id, who, isAlone);
        if (who !== userId) {
            await Promise.all([reload(), onChanged()]);
            return `${name} is not in the team any more. A room they have open closes when something happens there.`;
        }
        await onChanged();
        router.replace("/interviews/team");
        return "";
    });

    return (
        <section aria-labelledby="tm-people">
            <h2 id="tm-people">People</h2>
            <ul className="iv-list">
                {members.map((person) => {
                    const isMe = person.userId === userId;
                    return (
                        <li key={person.userId} className="tm-person">
                            <span><strong>{person.name}{isMe && " (you)"}</strong><small>{TEAM_ROLE_LABELS[person.role]}</small></span>
                            {confirming?.userId === person.userId ? (
                                <div className="iv-confirm">
                                    <p>
                                        {!isMe ? `Remove ${person.name}? They lose the candidates, questions and rooms of this team. Its rounds, and the scores they gave, stay.`
                                            : confirming.isAlone ? "You are alone in this team. If you leave, the team and its candidates are deleted. Your rounds and questions stay yours."
                                                : "Leave this team? You lose its candidates, questions and rooms. The rounds, and the scores you gave, stay with the team."}
                                    </p>
                                    <div className="iv-row">
                                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={() => remove(person, confirming.isAlone)}>
                                            {busy ? "One moment…" : !isMe ? "Yes, remove" : confirming.isAlone ? "Yes, delete the team" : "Yes, leave"}
                                        </button>
                                        <button type="button" className="iv-link" disabled={busy} onClick={() => setConfirming(null)}>{isMe ? "Stay" : "Keep"}</button>
                                    </div>
                                </div>
                            ) : (isMe || isAdmin) && (
                                <span className="iv-row">
                                    {!isMe && (
                                        <button type="button" className="iv-link" disabled={busy} aria-label={`Make ${person.name} ${person.role === "ADMIN" ? "a member" : "an admin"}`} onClick={() => changeRole(person)}>
                                            {person.role === "ADMIN" ? "Make a member" : "Make an admin"}
                                        </button>
                                    )}
                                    <button type="button" className="iv-link" disabled={busy} aria-label={isMe ? "Leave this team" : `Remove ${person.name}`} onClick={() => { setError(null); setConfirming({ userId: person.userId, isAlone: members.length === 1 }); }}>
                                        {isMe ? "Leave" : "Remove"}
                                    </button>
                                </span>
                            )}
                        </li>
                    );
                })}
            </ul>
            <p role="status" className="iv-hint">{message}</p>
            {error !== null && <ErrorNote error={error} returnTo={teamPath(team.id)} />}
        </section>
    );
}
