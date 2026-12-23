"use client";

import { useId } from "react";
import { DEFAULT_ROUND_MINUTES, ROUND_MINUTES, type RoundMinutes } from "@repo/common/interview";
import { useNow } from "@/hooks/useInterviews";
import { readWhen, timeLabel, whenFrom, zoneLabel, type When } from "@/lib/schedule";

const LENGTHS = ROUND_MINUTES.filter((m) => m !== 0);

/** Native inputs, so a phone shows its own picker. Both empty means there is no fixed time. */
export function WhenFields({ value, onChange, minutes, onMinutes, original }: {
    value: When;
    onChange: (value: When) => void;
    minutes: RoundMinutes;
    onMinutes: (minutes: RoundMinutes) => void;
    /** The time saved before. It may have passed, and that is fine. */
    original?: string | null;
}) {
    const id = useId();
    const now = useNow();
    const read = now === null ? null : readWhen(value, now, original);

    return (
        <div>
            <div className="iv-when">
                <div>
                    <label className="iv-label" htmlFor={`${id}-date`}>Date</label>
                    <input id={`${id}-date`} className="iv-input" type="date" aria-describedby={`${id}-about`} min={now === null || original ? undefined : whenFrom(now).date} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
                </div>
                <div>
                    <label className="iv-label" htmlFor={`${id}-time`}>Start</label>
                    <input id={`${id}-time`} className="iv-input" type="time" aria-describedby={`${id}-about`} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} />
                </div>
                <div>
                    <label className="iv-label" htmlFor={`${id}-length`}>Length</label>
                    <select id={`${id}-length`} className="iv-input" value={minutes || DEFAULT_ROUND_MINUTES} onChange={(e) => onMinutes(Number(e.target.value) as RoundMinutes)}>
                        {LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
                    </select>
                </div>
            </div>
            <p id={`${id}-about`} className="iv-hint" role="status">
                {now !== null && `Times are in your time zone (${zoneLabel()}). `}
                {read?.startsAt && !read.problem && `Ends at ${timeLabel(Date.parse(read.startsAt) + minutes * 60_000)}.`}
                {read && !read.startsAt && !read.problem && "Without a date and start, people can come in at any time."}
                {read?.note && <strong className="iv-note"> {read.note}</strong>}
            </p>
        </div>
    );
}
