/** Names, addresses and the last used team, for the pages of a team. */

import type { CandidateStatus, TeamCandidate, TeamRole } from "@repo/common/team";

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = { ADMIN: "Admin", MEMBER: "Member" };
export const STATUS_LABELS: Record<CandidateStatus, string> = { IN_PROGRESS: "In progress", OFFER: "Offer", REJECTED: "Rejected", ON_HOLD: "On hold" };

export const teamPath = (teamId: number) => `/interviews/team?team=${teamId}`;
export const candidatesPath = (teamId: number) => `/interviews/candidates?team=${teamId}`;
export const candidatePath = (teamId: number, id: number) => `${candidatesPath(teamId)}&candidate=${id}`;
export const planPath = (teamId: number, candidateId: number) => `/interviews/schedule?team=${teamId}&candidate=${candidateId}`;

/** The next candidate of a team is chosen on the plan page. A question someone wrote comes back as a copy, so only a built-in one can be named. */
export const planNextPath = (teamId: number, { track, problemId }: { track: string | null; problemId: string | null }) =>
    `/interviews/schedule?${new URLSearchParams({ team: String(teamId), ...(track && problemId && { track, problem: problemId }) })}`;

/** A row number from the address, or null */
export const idFrom = (text: string | null) => (text && /^[1-9]\d{0,9}$/.test(text) ? Number(text) : null);

const KEY = "quickdraw:team";
export function rememberTeam(id: number) {
    try { localStorage.setItem(KEY, String(id)); } catch { /* the first team is shown next time */ }
}
export function lastTeam(): number | null {
    try { return idFrom(localStorage.getItem(KEY)); } catch { return null; }
}

/** Every word must be somewhere in the name, position or email. */
export function findCandidates(all: TeamCandidate[], text: string, status: CandidateStatus | ""): TeamCandidate[] {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((c) => {
        const about = `${c.name} ${c.position ?? ""} ${c.email ?? ""}`.toLowerCase();
        return (!status || c.status === status) && words.every((word) => about.includes(word));
    });
}
