"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CANDIDATE_STATUSES, type CandidateStatus, type Team } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { useTeams } from "@/hooks/useTeams";
import { STATUS_LABELS, candidatePath, candidatesPath, findCandidates, idFrom } from "@/lib/teams";
import { CandidateDetail } from "./CandidateDetail";
import { CandidateForm, NO_DETAILS } from "./CandidateForm";
import { TeamSwitch } from "./TeamSwitch";

const PATH = "/interviews/candidates";

/** The list, or one candidate. The address says which, so Back works. */
export function Candidates() {
    const params = useSearchParams();
    const teamId = idFrom(params.get("team")), id = idFrom(params.get("candidate"));
    return teamId && id ? <CandidateDetail key={`${teamId}-${id}`} teamId={teamId} id={id} /> : <CandidateList />;
}

function CandidateList() {
    const { teams, team, error, reload } = useTeams();
    if (!teams || !team) {
        return (
            <>
                <h1>Candidates</h1>
                {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={PATH} />}
                {!teams && error === null && <p role="status" className="iv-empty">Loading…</p>}
                {teams && (
                    <>
                        <p className="iv-lead">A team keeps one page for each candidate, with every round, all scores and the decision. Make a team first, even if you are alone in it.</p>
                        <div className="iv-row iv-again"><Link href="/interviews/team" className="qd-btn">Make a team</Link></div>
                    </>
                )}
            </>
        );
    }
    return (
        <>
            <TeamSwitch teams={teams} team={team} pathOf={candidatesPath} />
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={PATH} />}
            <TeamCandidates key={team.id} team={team} />
        </>
    );
}

function TeamCandidates({ team }: { team: Team }) {
    const api = useInterviewsApi();
    const router = useRouter();
    const { data, error, reload } = useLoad(useCallback(() => api.candidates(team.id), [api, team.id]));
    useRefresh(reload, null);
    const [adding, setAdding] = useState(false);
    const [text, setText] = useState("");
    const [status, setStatus] = useState<CandidateStatus | "">("");
    const all = data?.candidates;
    const found = all && findCandidates(all, text, status);

    return (
        <>
            <div className="iv-title">
                <div>
                    <h1>Candidates</h1>
                    <p className="iv-lead">Everyone {team.name} is interviewing. Only the team can see this list.</p>
                </div>
                {!adding && <button type="button" className="qd-btn" onClick={() => setAdding(true)}>Add a candidate</button>}
            </div>
            {adding && (
                <CandidateForm
                    start={NO_DETAILS}
                    saveName="Add candidate"
                    returnTo={candidatesPath(team.id)}
                    onClose={() => setAdding(false)}
                    onSave={async (details) => router.push(candidatePath(team.id, (await api.createCandidate(team.id, details)).candidate.id))}
                />
            )}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={candidatesPath(team.id)} />}
            {!all && error === null && <p role="status" className="iv-empty">Loading the candidates…</p>}
            {all?.length === 0 && !adding && <p className="iv-empty">No candidates yet. Add one, then plan their first round.</p>}
            {!!all?.length && (
                <>
                    <div className="tm-filters">
                        <div>
                            <label className="iv-label" htmlFor="cd-search">Search</label>
                            <input id="cd-search" type="search" className="iv-input" placeholder="Name, position or email" value={text} onChange={(e) => setText(e.target.value)} />
                        </div>
                        <div>
                            <label className="iv-label" htmlFor="cd-status">Status</label>
                            <select id="cd-status" className="iv-input" value={status} onChange={(e) => setStatus(e.target.value as CandidateStatus | "")}>
                                <option value="">All</option>
                                {CANDIDATE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                            </select>
                        </div>
                    </div>
                    <p role="status" className="iv-hint">{found!.length === all.length ? `${all.length} ${all.length === 1 ? "candidate" : "candidates"}` : `${found!.length} of ${all.length}`}</p>
                    <ul className="iv-list">
                        {found!.map((c) => (
                            <li key={c.id}>
                                <Link href={candidatePath(team.id, c.id)}>
                                    <strong>{c.name}</strong>
                                    <small className="iv-email">{[c.position, c.email, c.rounds === 0 ? "no rounds yet" : `${c.rounds} ${c.rounds === 1 ? "round" : "rounds"}`].filter(Boolean).join(", ")}</small>
                                </Link>
                                <Status status={c.status} />
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </>
    );
}

export const Status = ({ status }: { status: CandidateStatus }) => <span className={`tm-status is-${status.toLowerCase()}`}>{STATUS_LABELS[status]}</span>;
