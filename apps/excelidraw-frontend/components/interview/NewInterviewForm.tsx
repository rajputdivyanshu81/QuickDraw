"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PRACTICE_TRACKS } from "@/config/practice-tracks";
import { useInterviewsApi } from "@/hooks/useInterviews";
import type { Track } from "@/lib/interviews-api";
import { AI_EXPLANATION, Switch } from "./AiSwitch";
import { ErrorNote } from "./ErrorNote";

const firstOpenTrack = PRACTICE_TRACKS.find((t) => t.status === "live") ?? PRACTICE_TRACKS[0]!;

export function NewInterviewForm() {
    const router = useRouter();
    const api = useInterviewsApi();
    const [track, setTrack] = useState(firstOpenTrack);
    const [problemId, setProblemId] = useState(firstOpenTrack.problems[0]?.id ?? "");
    const [aiEnabled, setAiEnabled] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const problem = track.problems.find((p) => p.id === problemId);

    const create = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const { interview } = await api.create({ mode: "company", track: track.label as Track, problemId, aiEnabled });
            // Stay busy until the next page opens, so a second click cannot create another.
            router.push(`/interviews/${interview.roomId}`);
        } catch (e) {
            setError(e);
            setBusy(false);
        }
    };

    return (
        <section aria-labelledby="iv-new-title">
            <h2 id="iv-new-title">New company interview</h2>
            <p className="iv-lead">A private room. Only people you invite can enter.</p>
            <form className="iv-form" onSubmit={create}>
                <fieldset className="iv-plain">
                    <legend className="iv-label">Round</legend>
                    <div className="iv-choice">
                        {PRACTICE_TRACKS.map((option) => (
                            <label key={option.id}>
                                <input
                                    type="radio"
                                    name="track"
                                    checked={track.id === option.id}
                                    disabled={option.status === "soon"}
                                    onChange={() => { setTrack(option); setProblemId(option.problems[0]?.id ?? ""); }}
                                />
                                <span><b>{option.label}</b> {option.name}{option.status === "soon" && " (coming soon)"}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div>
                    <label className="iv-label" htmlFor="iv-problem">Problem</label>
                    <select
                        id="iv-problem"
                        className="iv-input"
                        aria-describedby="iv-problem-about"
                        value={problemId}
                        onChange={(e) => setProblemId(e.target.value)}
                    >
                        {track.problems.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.difficulty})</option>)}
                    </select>
                    <p id="iv-problem-about" className="iv-hint">{problem?.description}</p>
                </div>

                <Switch
                    label="AI interviewer"
                    description={`Leave this off if a person is running the interview. ${AI_EXPLANATION} You can change it later.`}
                    checked={aiEnabled}
                    onChange={setAiEnabled}
                />

                {error !== null && <ErrorNote error={error} returnTo="/interviews" />}
                <button type="submit" className="qd-btn" disabled={busy || !problem}>
                    {busy ? "Creating…" : "Create interview"}
                </button>
            </form>
        </section>
    );
}
