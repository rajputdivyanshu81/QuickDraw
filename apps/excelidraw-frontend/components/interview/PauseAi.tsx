"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { errorMessage } from "@/lib/interviews-api";

/** For interviewers, to talk with the candidate themselves. While the AI is paused, it hears and says nothing. */
export function PauseAi({ roomId, paused, onChange, onUnsure }: {
    roomId: string;
    paused: boolean;
    onChange: (paused: boolean) => void;
    /** true after a failure. Then do not say that it hears nothing, also when the server has saved the pause. */
    onUnsure?: (unsure: boolean) => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<{ error: unknown; wanted: boolean } | null>(null);
    // After a failure the AI may not have heard of it, whatever the server has saved. So the button asks for the same again.
    const wanted = failure ? failure.wanted : !paused;
    const unsure = failure !== null;
    useEffect(() => {
        onUnsure?.(unsure);
        return () => onUnsure?.(false);
    }, [onUnsure, unsure]);

    const press = async () => {
        setBusy(true);
        try {
            const { aiPaused } = await api.pauseAi(roomId, wanted);
            onChange(aiPaused);
            setFailure(null);
        } catch (error) {
            setFailure({ error, wanted });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="grid justify-items-start gap-2">
            <button
                type="button"
                disabled={busy}
                onClick={press}
                title={wanted ? "The AI interviewer then hears and says nothing until you press Go on" : "The AI interviewer listens and speaks again"}
                className="rm-btn"
            >
                {wanted ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                {wanted ? "Pause AI" : "Go on"}
            </button>
            {failure && <p role="alert" className="text-sm text-warn">{errorMessage(failure.error)}</p>}
        </div>
    );
}
