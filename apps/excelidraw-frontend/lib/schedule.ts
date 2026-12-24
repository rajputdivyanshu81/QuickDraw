/** Dates and times of interviews. Everything is in the reader's own time zone unless it says otherwise. */

import { EARLY_JOIN_MINUTES } from "@repo/common/call";
import { ScheduleSchema, type RoundMinutes, type Schedule } from "@repo/common/interview";
import type { Interview } from "./interviews-api";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The text around the dates is English, so the dates are too. The order and clock follow the reader where they can. */
export function dateLocale(): string {
    const { locale } = new Intl.DateTimeFormat().resolvedOptions();
    return locale.startsWith("en") ? locale : "en-GB";
}
const format = (at: number | Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(dateLocale(), options).format(at);

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);

// Where an interview stands

type Timed = Pick<Interview, "startsAt" | "startedAt" | "endedAt" | "cancelledAt" | "roundMinutes" | "createdAt">;

/**
 * "open": the candidate may come in now. "late": its time is over and nobody started it, but the
 * room still works. "untimed": no planned time, so it can start whenever people are there.
 */
export type Phase = "ahead" | "open" | "late" | "untimed" | "running" | "finished" | "cancelled";

export function phaseOf(interview: Timed, now: number): Phase {
    const at = ms(interview.startsAt);
    if (interview.endedAt) return "finished";
    if (interview.cancelledAt) return "cancelled";
    if (interview.startedAt) return "running";
    if (at === null) return "untimed";
    if (now < at - EARLY_JOIN_MINUTES * MINUTE) return "ahead";
    return now <= at + interview.roundMinutes * MINUTE ? "open" : "late";
}

/** Can people meet there now? */
export const isJoinable = (phase: Phase) => phase === "open" || phase === "running" || phase === "late" || phase === "untimed";

/** Nobody is coming back to these, so they belong with the earlier ones, even if they were never finished. */
export function isForgotten(interview: Timed, now: number): boolean {
    const at = ms(interview.startedAt) ?? ms(interview.startsAt);
    if (at === null) return now > Date.parse(interview.createdAt) + 30 * DAY;
    return now > at + interview.roundMinutes * MINUTE + 12 * HOUR;
}

/** Soonest first. Those without a time come last, newest first. */
export function bySoonest(a: Timed, b: Timed): number {
    const [first, second] = [ms(a.startsAt), ms(b.startsAt)];
    if (first !== null && second !== null) return first - second;
    if (first !== null) return -1;
    if (second !== null) return 1;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

/** The one to show at the top: where people can meet now, or else the next one. */
export function nextUp<T extends Timed>(interviews: T[], now: number): T | undefined {
    const waiting = interviews.filter((i) => !isForgotten(i, now)).sort(bySoonest);
    const inPhase = (...phases: Phase[]) => waiting.find((i) => phases.includes(phaseOf(i, now)));
    // Someone who started a room today is probably on the way back to it
    const fresh = waiting.find((i) => phaseOf(i, now) === "untimed" && now < Date.parse(i.createdAt) + 12 * HOUR);
    return inPhase("running", "open") ?? fresh ?? inPhase("ahead") ?? inPhase("late") ?? inPhase("untimed");
}

// Text

const startOfDay = (at: number | Date) => {
    const day = new Date(at);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate());
};
/** Days are 23 or 25 hours long when the clocks change, so this rounds. */
const daysBetween = (from: number | Date, to: number | Date) => Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY);

export function dayLabel(at: number | Date, now: number): string {
    const days = daysBetween(now, at);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days === -1) return "Yesterday";
    const otherYear = new Date(at).getFullYear() !== new Date(now).getFullYear();
    return format(at, { weekday: "long", day: "numeric", month: "long", ...(otherYear && { year: "numeric" }) });
}

export const timeLabel = (at: number | Date) => format(at, { hour: "numeric", minute: "2-digit" });

/** "Tomorrow at 10:00 am" */
export const whenLabel = (iso: string, now: number) => `${dayLabel(Date.parse(iso), now)} at ${timeLabel(Date.parse(iso))}`;

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "in 25 minutes", "in 3 hours", "in 2 days". Only for times ahead. */
export function startsIn(at: number, now: number): string {
    const minutes = Math.max(0, Math.round((at - now) / MINUTE));
    if (minutes === 0) return "now";
    if (minutes < 60) return `in ${count(minutes, "minute")}`;
    if (minutes < 24 * 60) return `in ${count(Math.round(minutes / 60), "hour")}`;
    return `in ${count(Math.max(1, daysBetween(now, at)), "day")}`;
}

export function lengthLabel(milliseconds: number): string {
    const minutes = Math.round(milliseconds / MINUTE);
    if (minutes < 1) return "Under a minute";
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

const zoneName = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;
/** "America/New York" */
export const zoneLabel = () => zoneName().replaceAll("_", " ");

/** The whole date with its time zone, for someone who may live in another one. "GMT+5:30", because IST means three places. */
export function fullWhen(iso: string, timeZone = zoneName()): string {
    const at = Date.parse(iso);
    const day = format(at, { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const time = format(at, { timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "shortOffset" });
    return `${day} at ${time} (${timeZone.replaceAll("_", " ")})`;
}

// The date and time fields

/** What the native date and time inputs hold. */
export interface When { date: string; time: string }

export const NO_TIME: When = { date: "", time: "" };
const two = (n: number) => String(n).padStart(2, "0");

export function whenFrom(at: number | string | Date): When {
    const local = new Date(at);
    return {
        date: `${String(local.getFullYear()).padStart(4, "0")}-${two(local.getMonth() + 1)}-${two(local.getDate())}`,
        time: `${two(local.getHours())}:${two(local.getMinutes())}`,
    };
}

/** The next full or half hour that is at least 30 minutes away. */
export function defaultWhen(now: number): When {
    const at = new Date(now + 30 * MINUTE);
    // On the reader's clock: some zones are 15 or 45 minutes off the others
    at.setMinutes(Math.ceil((at.getMinutes() + at.getSeconds() / 60) / 30) * 30, 0, 0);
    return whenFrom(at);
}

export interface ReadWhen {
    /** null when both fields are empty: an interview without a fixed time */
    startsAt: string | null;
    /** Why this cannot be saved */
    problem?: string;
    /** What happens to this time because the clocks change that day */
    note?: string;
}

const same = (a: When, b: When) => a.date === b.date && a.time === b.time;

/** Turns the fields into a moment. `original` is what was saved before, and stays exactly as it was if nobody changed it. */
export function readWhen(when: When, now: number, original?: string | null): ReadWhen {
    // Also covers a time that has passed, and the second 1:30 on the night the clocks go back
    if (original && same(when, whenFrom(original))) return { startsAt: original };
    if (!when.date && !when.time) return { startsAt: null };
    if (!when.date || !when.time) return { startsAt: null, problem: "Enter both a date and a start time, or leave both empty." };

    const at = new Date(`${when.date}T${when.time}`);
    if (Number.isNaN(at.getTime())) return { startsAt: null, problem: "This is not a valid date." };
    if (at.getTime() < now - MINUTE) return { startsAt: null, problem: "This time has already passed." };
    if (at.getTime() > now + 365 * DAY) return { startsAt: null, problem: "Choose a date within the next year." };

    const startsAt = at.toISOString();
    if (!same(when, whenFrom(at))) {
        return { startsAt, note: `The clocks change that night and this time is skipped. The interview starts at ${timeLabel(at)}.` };
    }
    // Lord Howe Island changes by half an hour, everyone else by one
    if ([30 * MINUTE, HOUR].some((later) => same(when, whenFrom(at.getTime() + later)))) {
        return { startsAt, note: `The clocks change that night and this time happens twice. We use the first one, ${format(at, { hour: "numeric", minute: "2-digit", timeZoneName: "shortOffset" })}.` };
    }
    return { startsAt };
}

/** The form for booking and editing, as it is typed. */
export interface ScheduleForm { title: string; email: string; notes: string; when: When; minutes: RoundMinutes }

/** What to send, or the first thing to put right. */
export function readSchedule(form: ScheduleForm, now: number, original?: string | null): { schedule: Schedule } | { problem: string } {
    if (!form.title.trim()) return { problem: "Enter a title." };
    const { startsAt, problem } = readWhen(form.when, now, original);
    if (problem) return { problem };
    // The browser accepts addresses the server does not, such as a@b
    if (!ScheduleSchema.shape.candidateEmail.safeParse(form.email.trim()).success) return { problem: "Check the candidate's email address." };
    const parsed = ScheduleSchema.safeParse({ title: form.title, startsAt, candidateEmail: form.email.trim(), candidateNotes: form.notes });
    return parsed.success ? { schedule: parsed.data } : { problem: "Something here is not valid. Check what you entered." };
}

// The week

export interface Day { start: number; end: number }

/** Today and the six days after it. */
export function weekFrom(now: number): Day[] {
    const today = new Date(now);
    const day = (offset: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset).getTime();
    return Array.from({ length: 7 }, (_, i) => ({ start: day(i), end: day(i + 1) }));
}

/** The ruler shows 7 in the morning to 9 in the evening, which is where interviews happen. */
export const RULER = { from: 7, hours: 14 } as const;

/** Where a time stands on the ruler of its day, 0 to 100. Times outside it sit on the edge. */
export function rulerPosition(at: number): number {
    const time = new Date(at);
    const hour = time.getHours() + time.getMinutes() / 60 - RULER.from;
    return Math.min(1, Math.max(0, hour / RULER.hours)) * 100;
}

// Links

/** A page of Google Calendar with the event filled in. It holds no invite link, because calendars are often shared. */
export function calendarUrl({ title, startsAt, minutes, roomUrl }: { title: string; startsAt: string; minutes: number; roomUrl: string }): string {
    const utc = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, "");
    const start = Date.parse(startsAt);
    const url = new URL("https://calendar.google.com/calendar/render");
    url.searchParams.set("action", "TEMPLATE");
    url.searchParams.set("text", title);
    url.searchParams.set("dates", `${utc(start)}/${utc(start + minutes * MINUTE)}`);
    url.searchParams.set("details", `The interview is in QuickDraw: ${roomUrl}`);
    url.searchParams.set("location", roomUrl);
    return url.href;
}

/** Opens the reader's email app. Not URLSearchParams: email apps show its plus signs instead of spaces. */
export function mailtoUrl({ to, subject, text }: { to: string; subject: string; text: string }): string {
    return `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\r?\n/g, "\r\n"))}`;
}

// The list of earlier interviews

export interface Page<T> { interviews: T[]; nextBefore: number | null }

/** Puts a fresh first page over what is already on screen, and keeps the older pages someone opened. */
export function refreshPage<T extends Pick<Interview, "roomId" | "createdAt">>(shown: Page<T> | null, fresh: Page<T>): Page<T> {
    const last = fresh.interviews.at(-1);
    if (!shown || !last || fresh.nextBefore === null) return fresh;
    const seen = new Set(fresh.interviews.map((i) => i.roomId));
    const older = shown.interviews.filter((i) => !seen.has(i.roomId) && Date.parse(i.createdAt) <= Date.parse(last.createdAt));
    return older.length ? { interviews: [...fresh.interviews, ...older], nextBefore: shown.nextBefore } : fresh;
}

export function addPage<T extends Pick<Interview, "roomId">>(shown: Page<T> | null, next: Page<T>): Page<T> {
    const seen = new Set(shown?.interviews.map((i) => i.roomId));
    return { interviews: [...(shown?.interviews ?? []), ...next.interviews.filter((i) => !seen.has(i.roomId))], nextBefore: next.nextBefore };
}
