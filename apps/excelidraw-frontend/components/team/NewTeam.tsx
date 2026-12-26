"use client";

import { useState, type FormEvent } from "react";
import type { Team } from "@repo/common/team";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi } from "@/hooks/useInterviews";

export function NewTeam({ onMade, onClose }: { onMade: (team: Team) => unknown; onClose?: () => void }) {
    const api = useInterviewsApi();
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    const make = async (e: FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const { team } = await api.createTeam(name);
            // The form can stay on the page, when the list of teams does not load. It must not make the same team again.
            setName("");
            await onMade(team);
        } catch (e) {
            setError(e);
        }
        setBusy(false);
    };

    return (
        <form className="iv-form tm-narrow" onSubmit={make}>
            <div>
                <label className="iv-label" htmlFor="tm-new">Name of the team</label>
                <input id="tm-new" className="iv-input" required maxLength={80} autoComplete="off" autoFocus={!!onClose} placeholder="Acme backend hiring" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {error !== null && <ErrorNote error={error} returnTo="/interviews/team" />}
            <div className="iv-row">
                <button type="submit" className="qd-btn" disabled={busy}>{busy ? "Making the team…" : "Make the team"}</button>
                {onClose && <button type="button" className="iv-link" disabled={busy} onClick={onClose}>Cancel</button>}
            </div>
        </form>
    );
}
