"use client";

import { useRouter } from "next/navigation";
import type { Team } from "@repo/common/team";

/** Only for people in more than one team. */
export function TeamSwitch({ teams, team, pathOf }: { teams: Team[]; team: Team; pathOf: (id: number) => string }) {
    const router = useRouter();
    if (teams.length < 2) return null;
    return (
        <div className="tm-switch">
            <label className="iv-label" htmlFor="tm-switch">Team</label>
            <select id="tm-switch" className="iv-input" value={team.id} onChange={(e) => router.push(pathOf(Number(e.target.value)))}>
                {teams.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
        </div>
    );
}
