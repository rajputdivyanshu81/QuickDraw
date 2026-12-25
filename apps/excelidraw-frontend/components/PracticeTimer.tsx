"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Pause, Play, Square, Timer as TimerIcon } from "lucide-react";
import { formatSeconds } from "@/lib/interview-stages";
import { TIMER_MINUTES, loadTimer, pauseTimer, resumeTimer, saveTimer, secondsLeft, startTimer, watchTimer, type PracticeTimer as Saved } from "@/lib/practice-timer";
import { Notice } from "./Notice";
import { Popover } from "./Popover";
import { playAlarm } from "./Timer";

/**
 * Practise against the clock. Off until someone chooses a time, and it never touches the code:
 * at the end there is a sound and a message. All windows of a browser share it.
 */
export function PracticeTimer() {
    const [timer, setTimer] = useState<Saved | null>(null);
    const [now, setNow] = useState(0);
    const bar = useRef<HTMLDivElement>(null);
    /** The pressed button may go away, so the focus moves to the one that took its place. */
    const refocus = useRef(false);

    useEffect(() => {
        const read = () => { setNow(Date.now()); setTimer(loadTimer()); };
        read();
        return watchTimer(read);
    }, []);

    const change = (next: Saved | null) => {
        refocus.current = true;
        saveTimer(next);
        setNow(Date.now());
        setTimer(next);
    };
    useEffect(() => {
        if (refocus.current) bar.current?.querySelector("button")?.focus();
        refocus.current = false;
    }, [timer]);

    const left = timer && secondsLeft(timer, now);
    const running = !!timer && timer.endsAt !== null;
    const over = running && left === 0;

    useEffect(() => {
        if (!running || over) return;
        const tick = () => setNow(Date.now());
        const interval = setInterval(tick, 250);
        document.addEventListener("visibilitychange", tick);
        return () => {
            clearInterval(interval);
            document.removeEventListener("visibilitychange", tick);
        };
    }, [running, over]);

    useEffect(() => {
        if (!over) return;
        // Another window may have been first
        const newest = loadTimer();
        if (!newest || newest.rang) return;
        saveTimer({ ...newest, rang: true });
        playAlarm();
    }, [over]);

    if (!timer || over) {
        return (
            <div ref={bar} className="shrink-0">
                <Popover title="Timer" className="rm-btn" panelClassName="w-[264px] p-4" button={<><TimerIcon aria-hidden="true" /><span className="hidden sm:inline">Timer</span></>}>
                    {() => (
                        <div className="grid gap-3">
                            <p className="text-sm text-muted">Practise with a limit, as in an interview. When the time is up, you can still go on.</p>
                            <div className="grid grid-cols-3 gap-1.5">
                                {TIMER_MINUTES.map((minutes) => (
                                    <button key={minutes} type="button" onClick={() => change(startTimer(minutes, Date.now()))} className="rm-btn !px-0">{minutes} min</button>
                                ))}
                            </div>
                        </div>
                    )}
                </Popover>
                {timer && (
                    <Notice role="alert">
                        <Bell aria-hidden="true" className="h-5 w-5 shrink-0 text-marigold" />
                        <span><strong>Your {timer.minutes} minutes are up.</strong> Go on if you like.</span>
                        <button type="button" onClick={() => change(null)} className="rm-btn">Dismiss</button>
                    </Notice>
                )}
            </div>
        );
    }

    const warning = left! <= 60 ? "1 minute left" : left! <= 300 ? "5 minutes left" : "";
    return (
        <div ref={bar} role="group" aria-label="Timer" className="flex shrink-0 items-center">
            {/* Not read aloud every second. The sentence below is, when it changes. */}
            <span role="timer" className={`px-2 font-num text-[17px] tabular-nums ${warning ? "text-marigold" : ""}`}>{formatSeconds(left!)}</span>
            {running
                ? <button key="pause" type="button" title="Pause the timer" aria-label="Pause the timer" onClick={() => change(pauseTimer(timer, Date.now()))} className="rm-icon"><Pause /></button>
                : <button key="go" type="button" title="Go on with the timer" aria-label="Go on with the timer" onClick={() => change(resumeTimer(timer, Date.now()))} className="rm-icon"><Play /></button>}
            <button type="button" title="Stop the timer" aria-label="Stop the timer" onClick={() => change(null)} className="rm-icon"><Square /></button>
            <span role="status" className="sr-only">{running ? warning : "Timer paused"}</span>
        </div>
    );
}
