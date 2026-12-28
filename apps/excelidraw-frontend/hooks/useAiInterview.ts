"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { InterviewState } from "@repo/common/types";
import type { LiveInterview } from "@/lib/interviews-api";
import type { LiveStage } from "./useInterviewStage";

/** Longer after a press, the AI starts for another reason: the server refused the press, or it got lost. */
const PRESS_MS = 30_000;

/**
 * The AI interviewer of a company interview. It runs while it is on, the interview is between start and Finish, and a problem is
 * chosen or shown. Only what the server has saved counts, because it lets nobody into the call before that.
 */
export function useAiInterview({ interview, live, said, isShowing }: {
    interview: LiveInterview | undefined;
    live: LiveStage | null;
    /** What the server said last. `live` is ahead of it for a moment after a press. */
    said: InterviewState | null;
    /** The shown problem is not saved yet. */
    isShowing: boolean;
}) {
    const isOn = interview?.mode === "company" && interview.aiEnabled && live?.aiEnabled !== false;
    const { startedAt, endedAt } = said ?? interview ?? {};
    const hasProblem = !!interview?.track || !!interview?.shownProblem;
    // When the problem is taken away later, the AI goes on
    const [goesOn, setGoesOn] = useState(false);
    const runs = isOn && !!startedAt && !endedAt && !live?.endedAt && (goesOn || (hasProblem && !isShowing));
    if (goesOn !== runs) setGoesOn(runs);

    const pressedAt = useRef(0);
    const [joins, setJoins] = useState(false);
    useEffect(() => {
        setJoins(runs && Date.now() - pressedAt.current < PRESS_MS);
        if (runs) pressedAt.current = 0;
    }, [runs]);
    const onJoined = useCallback(() => setJoins(false), []);
    // Also when the server did not save the one that was shown here
    useEffect(() => { if (!hasProblem) pressedAt.current = 0; }, [hasProblem]);

    const missing = { on: !interview?.aiEnabled, start: !live?.startedAt || !!live.endedAt, problem: !hasProblem };
    /** Say this before the change. The window that did the last thing that was missing joins the AI by itself, and no other one: each listener uses voice minutes. */
    const did = (what: keyof typeof missing) => {
        if (!runs && missing[what] && Object.values(missing).filter(Boolean).length === 1) pressedAt.current = Date.now();
    };

    return { runs, joins, onJoined, did };
}
