"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Pause, Play, RotateCcw, Timer as TimerIcon } from "lucide-react";
import { formatSeconds } from "@/lib/interview-stages";
import { Notice } from "./Notice";
import { Popover } from "./Popover";

const PRESETS = [1, 3, 5, 10, 15, 25];
const MAX_MINUTES = 120;

export function playAlarm() {
    try {
        const audio = new AudioContext();
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.connect(volume);
        volume.connect(audio.destination);
        tone.frequency.value = 880;
        volume.gain.value = 0.5;
        tone.start();
        tone.stop(audio.currentTime + 0.8);
        tone.onended = () => audio.close();
    } catch (e) {
        console.warn("The timer could not play its sound", e);
    }
}

/** A countdown that only this person sees. Interviews have a shared one in the stage bar. */
export function Timer() {
    const length = useRef(5 * 60);
    const [left, setLeft] = useState(length.current);
    /** Counts towards a moment, because browsers slow down timers in tabs that are not in view. */
    const [endsAt, setEndsAt] = useState<number | null>(null);
    const [timeUp, setTimeUp] = useState(false);
    const [minutes, setMinutes] = useState("5");
    const running = endsAt !== null;

    useEffect(() => {
        if (endsAt === null) return;
        const timer = setInterval(() => {
            const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
            setLeft(seconds);
            if (seconds > 0) return;
            setEndsAt(null);
            setTimeUp(true);
            playAlarm();
        }, 250);
        return () => clearInterval(timer);
    }, [endsAt]);

    const run = (seconds: number) => {
        setLeft(seconds);
        setTimeUp(false);
        setEndsAt(Date.now() + seconds * 1000);
    };
    const startNew = (mins: number) => {
        length.current = mins * 60;
        run(length.current);
    };
    const reset = () => {
        setEndsAt(null);
        setTimeUp(false);
        setLeft(length.current);
    };
    const custom = Number(minutes);
    const validCustom = Number.isInteger(custom) && custom > 0 && custom <= MAX_MINUTES;

    return (
        <>
            <Popover
                title="Timer"
                beside
                className={`rm-rail-item ${running ? "!text-paper" : ""}`}
                panelClassName="w-[248px] p-4"
                button={<><TimerIcon />{running || left !== length.current ? <span className="font-num tabular-nums">{formatSeconds(left)}</span> : "Timer"}</>}
            >
                {(close) => (
                    <div className="grid gap-3">
                        <div className="flex items-center justify-between">
                            <span role="timer" className="font-num text-[27px] tabular-nums">{formatSeconds(left)}</span>
                            <span className="flex">
                                {running
                                    ? <button type="button" title="Pause" aria-label="Pause" onClick={() => setEndsAt(null)} className="rm-icon"><Pause /></button>
                                    : <button type="button" title="Start" aria-label="Start" onClick={() => run(left || length.current)} className="rm-icon"><Play /></button>}
                                <button type="button" title="Reset" aria-label="Reset" onClick={reset} className="rm-icon"><RotateCcw /></button>
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                            {PRESETS.map((mins) => (
                                <button key={mins} type="button" onClick={() => { startNew(mins); close(); }} className="rm-btn !px-0">{mins} min</button>
                            ))}
                        </div>
                        <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (validCustom) { startNew(custom); close(); } }}>
                            <input type="number" min="1" max={MAX_MINUTES} aria-label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="rm-field w-full" />
                            <button type="submit" disabled={!validCustom} className="rm-btn">Start</button>
                        </form>
                    </div>
                )}
            </Popover>
            {timeUp && (
                <Notice role="alert">
                    <Bell className="h-5 w-5 text-marigold" /><strong>Time is up</strong>
                    <button type="button" onClick={reset} className="rm-btn">Dismiss</button>
                </Notice>
            )}
        </>
    );
}
