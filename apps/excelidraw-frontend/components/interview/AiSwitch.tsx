"use client";

import { useState } from "react";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { ErrorNote } from "./ErrorNote";

export const AI_EXPLANATION =
    "When it is on, an AI interviewer can talk with people who press AI voice in the room. That is separate from the video call. Everyone in the room is told. It uses an interviewer's own AI key, so an interviewer with a key must press AI voice too.";

export function Switch({ checked, onChange, label, description, disabled }: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label: string;
    description: string;
    disabled?: boolean;
}) {
    return (
        <label className="iv-switch">
            <input
                type="checkbox"
                role="switch"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
            />
            <span className="iv-switch-track" aria-hidden="true" />
            <span className="iv-switch-text">
                <strong>{label}</strong> <span className="iv-switch-state">{checked ? "On" : "Off"}</span>
                <small>{description}</small>
            </span>
        </label>
    );
}

/** Turns the AI interviewer on or off in a live interview. */
export function AiSwitch({ roomId, enabled, onChange, onFailed }: {
    roomId: string;
    enabled: boolean;
    onChange: (enabled: boolean) => void;
    /** Fetch the real setting. A request that timed out may still have worked. */
    onFailed: () => void;
}) {
    const api = useInterviewsApi();
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<{ error: unknown; wanted: boolean } | null>(null);

    const change = async (wanted: boolean) => {
        setBusy(true);
        try {
            const { aiEnabled } = await api.setAi(roomId, wanted);
            onChange(aiEnabled);
            // Not before: until the server answers, the AI may still be in the call.
            setFailure(null);
        } catch (error) {
            setFailure({ error, wanted });
            onFailed();
        } finally {
            setBusy(false);
        }
    };

    // After a failed "off" the AI may still be in the call, whatever the server has saved.
    // Showing "off" would be wrong, and the next click would turn it back on.
    const mayStillBeOn = failure?.wanted === false;

    return (
        <div>
            <Switch
                label="AI interviewer"
                description={AI_EXPLANATION}
                checked={enabled || mayStillBeOn}
                disabled={busy}
                onChange={change}
            />
            {failure && <ErrorNote error={failure.error} />}
            {mayStillBeOn && (
                <button type="button" className="iv-link" disabled={busy} onClick={() => change(false)}>Turn it off again</button>
            )}
        </div>
    );
}
