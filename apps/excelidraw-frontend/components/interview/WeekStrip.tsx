"use client";

import Link from "next/link";
import { interviewTitle } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";
import { isJoinable, phaseOf, rulerPosition, timeLabel, weekFrom, dateLocale } from "@/lib/schedule";

/** The next seven days with their interviews. The ruler under each day runs from morning to evening. */
export function WeekStrip({ interviews, now }: { interviews: Interview[]; now: number }) {
    const planned = [...new Map(interviews.map((i) => [i.roomId, i])).values()]
        .flatMap((interview) => (interview.startsAt && !interview.cancelledAt ? [{ interview, at: Date.parse(interview.startsAt) }] : []))
        .sort((a, b) => a.at - b.at);
    const name = (at: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(dateLocale(), options).format(at);

    return (
        // It scrolls on a phone, so it takes the focus for people without a mouse
        <div className="iv-week" role="region" aria-label="Your next seven days" tabIndex={0}>
            <ol>
                {weekFrom(now).map(({ start, end }, i) => {
                    const items = planned.filter(({ at }) => at >= start && at < end);
                    return (
                        <li key={start} className={i === 0 ? "is-today" : undefined}>
                            <p>
                                <strong>{i === 0 ? "Today" : <><span aria-hidden="true">{name(start, { weekday: "short" })}</span><span className="iv-sr">{name(start, { weekday: "long" })}</span></>}</strong>{" "}
                                {name(start, { day: "numeric", month: "short" })}
                            </p>
                            {items.length === 0
                                ? <span className="iv-sr">Nothing booked</span>
                                : (
                                    <ul>
                                        {items.map(({ interview, at }) => (
                                            <li key={interview.roomId}>
                                                <Link href={`/interviews/${interview.roomId}`} title={`${timeLabel(at)} ${interviewTitle(interview)}`} className={isJoinable(phaseOf(interview, now)) ? "is-open" : undefined}>
                                                    <b>{timeLabel(at)}</b> {interviewTitle(interview)}
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            <div className="iv-ticks" aria-hidden="true">
                                {items.map(({ interview, at }) => <i key={interview.roomId} style={{ left: `${rulerPosition(at)}%` }} />)}
                                {i === 0 && <i className="is-now" style={{ left: `${rulerPosition(now)}%` }} />}
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
