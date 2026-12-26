"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { idFrom, lastTeam, rememberTeam } from "@/lib/teams";
import { useInterviewsApi, useLoad } from "./useInterviews";

/** The teams of this person, and the one that is open: from the address, or else the last one they used. */
export function useTeams() {
    const api = useInterviewsApi();
    const { data, error, reload } = useLoad(api.teams);
    const asked = idFrom(useSearchParams().get("team"));
    const teams = data?.teams;
    // Read only once the teams are here, so never on the server
    const find = (id: number | null) => teams?.find((t) => t.id === id);
    const team = teams && (find(asked) ?? find(lastTeam()) ?? teams[0]);
    const id = team?.id;
    useEffect(() => { if (id) rememberTeam(id); }, [id]);
    return { teams, team, error, reload };
}
