"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import type { TeamCandidate, TeamPerson, TeamRound } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { STATUS_LABELS, candidatesPath } from "@/lib/teams";

const MAX_INTERVIEWERS = 10;

/** For which team, which candidate, and who interviews. Without a team everything is as it always was. */
export function useRoundPicker(startTeam: number | null, startCandidate: number | null) {
    const api = useInterviewsApi();
    const [teamId, setTeamId] = useState(startTeam);
    const [candidateId, setCandidateId] = useState(startCandidate);
    const [interviewerIds, setInterviewerIds] = useState<string[]>([]);
    const teams = useLoad(api.teams);
    const inside = useLoad(useCallback(async () => {
        if (!teamId) return null;
        const [{ members }, { candidates }] = await Promise.all([api.team(teamId), api.candidates(teamId)]);
        return { teamId, members, candidates };
    }, [api, teamId]));
    // Not the one of the team before
    const loaded = inside.data?.teamId === teamId ? inside.data : null;
    const candidate = loaded?.candidates.find((c) => c.id === candidateId);

    const choose = useCallback((id: number | null) => {
        setTeamId(id);
        setCandidateId(null);
        setInterviewerIds([]);
    }, []);
    const round: TeamRound | undefined = teamId && candidate ? { teamId, candidateId: candidate.id, interviewerIds } : undefined;
    return { teams, inside, loaded, teamId, choose, candidate, setCandidateId, interviewerIds, setInterviewerIds, round, isReady: !teamId || !!round };
}
type RoundPickerState = ReturnType<typeof useRoundPicker>;

/** Shows nothing to people without a team. */
export function RoundPicker({ picker }: { picker: RoundPickerState }) {
    const id = useId();
    const { teams, inside, loaded, teamId, choose } = picker;
    const all = teams.data?.teams ?? [];
    // From an old link, or they have left
    const isLost = !!teamId && !!teams.data && !all.some((t) => t.id === teamId);
    useEffect(() => { if (isLost) choose(null); }, [isLost, choose]);

    if (!all.length) return teams.error !== null ? <ErrorNote error={teams.error} onRetry={teams.reload} returnTo="/interviews/schedule" /> : null;
    return (
        <>
            <div>
                <label className="iv-label" htmlFor={`${id}-team`}>For</label>
                <select id={`${id}-team`} className="iv-input" value={teamId ?? ""} onChange={(e) => choose(Number(e.target.value) || null)}>
                    <option value="">Just me, without a team</option>
                    {all.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
            </div>
            {!!teamId && !loaded && inside.error === null && <p role="status" className="iv-hint">Loading the team…</p>}
            {!!teamId && inside.error !== null && <ErrorNote error={inside.error} onRetry={inside.reload} returnTo="/interviews/schedule" />}
            {!!teamId && loaded && <Who id={id} picker={picker} teamId={teamId} candidates={loaded.candidates} members={loaded.members} />}
        </>
    );
}

function Who({ id, picker, teamId, candidates, members }: {
    id: string; picker: RoundPickerState; teamId: number; candidates: TeamCandidate[]; members: TeamPerson[];
}) {
    const { userId } = useAuth();
    const { candidate, setCandidateId, interviewerIds, setInterviewerIds } = picker;
    const others = members.filter((m) => m.userId !== userId);
    const isFull = interviewerIds.length >= MAX_INTERVIEWERS;

    return (
        <>
            <div>
                <label className="iv-label" htmlFor={`${id}-candidate`}>Candidate</label>
                <select id={`${id}-candidate`} className="iv-input" required aria-describedby={`${id}-candidate-hint`} value={candidate?.id ?? ""} onChange={(e) => setCandidateId(Number(e.target.value) || null)}>
                    <option value="">Choose a candidate</option>
                    {candidates.map((c) => (
                        <option key={c.id} value={c.id}>{[c.name, c.position, c.status !== "IN_PROGRESS" && STATUS_LABELS[c.status].toLowerCase()].filter(Boolean).join(", ")}</option>
                    ))}
                </select>
                <p id={`${id}-candidate-hint`} className="iv-hint">
                    {candidate && (candidate.email ? <span className="iv-email">Their address is {candidate.email}. </span> : "This candidate has no email address, so you send the link yourself. ")}
                    <Link href={candidatesPath(teamId)}>{candidates.length ? "Someone else? Add them to the list first" : "Add a candidate first"}</Link>
                </p>
            </div>
            <fieldset className="iv-plain">
                <legend className="iv-label">Who interviews with you</legend>
                {others.length === 0
                    ? <p className="iv-hint">You are alone in this team, so you interview by yourself.</p>
                    : (
                        <div className="iv-choice">
                            {others.map((m) => {
                                const isOn = interviewerIds.includes(m.userId);
                                return (
                                    <label key={m.userId}>
                                        <input
                                            type="checkbox"
                                            checked={isOn}
                                            disabled={!isOn && isFull}
                                            onChange={() => setInterviewerIds((now) => (isOn ? now.filter((i) => i !== m.userId) : [...now, m.userId]))}
                                        />
                                        <b>{m.name}</b>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                {others.length > 0 && <p className="iv-hint">The interview shows up for them under Interviews. We do not email them.</p>}
            </fieldset>
        </>
    );
}
