/**
 * LiveKit gives one number of free voice minutes a month for all people together, and cannot limit one person.
 * So we count here, before every start. See docs/decisions/051-voice-minutes.md.
 */
import { Prisma, prismaClient } from '@repo/db/client';
import { holdAccount } from '@repo/db/user-sync';
import { isInVoice, takeOutOfVoice } from './ai-interviewer.js';
import { HttpError } from './http.js';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
/** The part of the month that practice can use up. What is left is there for interviews. */
const FOR_PRACTICE = 3 / 4;
/** In minutes. Nobody starts for less, and no call is longer, also of people without a limit. */
const SHORTEST = 2, LONGEST = 120;
/** How many minutes longer than the round the AI can stay. */
const AFTER_ROUND = 30;
/** A browser says every minute that it is still there. When it was silent for this long, we ask LiveKit. */
const SILENT_MS = 3 * MINUTE;
const ASK_AT_ONCE = 10;

function setting(name: string, usual: number): number {
    const text = process.env[name]?.trim();
    const value = Number(text);
    return text && Number.isInteger(value) && value >= 0 ? value : usual;
}
// Read when they are needed: the settings from .env are not there yet while the files load
const perMonth = () => setting('VOICE_MINUTES_PER_MONTH', 4_000);
export const perPerson = () => setting('VOICE_MINUTES_PER_PERSON', 45);
const isUnlimited = (userId: string) => (process.env.VOICE_UNLIMITED_USERS ?? '').split(',').some(id => id.trim() === userId);

// Days and months are those of UTC, for everybody
const dayOf = (now: Date) => new Date(Math.floor(now.getTime() / DAY) * DAY);
const monthOf = (now: Date, later = 0) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + later, 1));
/** Our columns hold UTC. Without this, PostgreSQL would read them in the time zone of its own settings. */
const inUtc = (date: Date) => Prisma.sql`(${date}::timestamptz AT TIME ZONE 'UTC')`;
/** Whole minutes, as LiveKit counts them. */
const minutesFrom = (start: Date, end: Date) => Math.max(1, Math.ceil((end.getTime() - start.getTime()) / MINUTE));

/** Minutes of this month: used, or kept free for a call that runs now. */
export interface Used {
    all: number;
    practice: number;
    practiceToday: number;
    /** Practice of this person today. */
    mine: number;
}
/** What stops somebody from having more minutes. */
export type Limit = 'person' | 'day' | 'month';

export function practiceLeft(used: Used, now: Date): { minutes: number; limit: Limit } {
    const daysLeft = (monthOf(now, 1).getTime() - dayOf(now).getTime()) / DAY;
    // Every day gets the same. What nobody used is shared out again over the days that are left.
    const share = Math.floor((perMonth() * FOR_PRACTICE - (used.practice - used.practiceToday)) / daysLeft);
    const limits: { minutes: number; limit: Limit }[] = [
        { minutes: perMonth() - used.all, limit: 'month' },
        { minutes: share - used.practiceToday, limit: share < SHORTEST ? 'month' : 'day' },
        { minutes: perPerson() - used.mine, limit: 'person' }
    ];
    return limits.reduce((least, next) => next.minutes < least.minutes ? next : least);
}

const againAfter = (limit: Limit, now: Date) => limit === 'month' ? monthOf(now, 1) : new Date(dayOf(now).getTime() + DAY);

export interface VoiceStart {
    userId: string;
    /** null for a call without a room. */
    roomId: number | null;
    /** null when somebody practises. */
    interview: { adminId: string; roundMinutes: number } | null;
}
export interface StartedCall { id: string; endsAt: Date }
/** `again`: when new minutes come. */
export interface NoMinutes { limit: Limit; again: Date }

const running = (now: Date) => ({ endedAt: null, endsAt: { gt: now } });
interface Row { id: string; startedAt: Date; seenAt: Date; endsAt: Date }

/** When somebody left who did not say so: before the next sign was due. */
const lastMoment = ({ seenAt, endsAt }: Row) => new Date(Math.min(seenAt.getTime() + MINUTE, endsAt.getTime(), Date.now()));

const seen = (id: string) => prismaClient.voiceCall.updateMany({ where: { id, endedAt: null }, data: { seenAt: new Date() } });

/** Gives back what was kept free and not used. */
async function close({ id, startedAt }: Row, end: Date): Promise<void> {
    await prismaClient.voiceCall.updateMany({ where: { id, endedAt: null }, data: { endedAt: end, minutes: minutesFrom(startedAt, end) } });
}

/**
 * Closes the calls of people who left without a word, such as after a crash. LiveKit knows who that is. Nobody is thrown
 * out: our own server may have been away, and then no browser could reach it. Silence is also no way to get minutes for
 * nothing, because seeing somebody at LiveKit counts like a sign. Gives back whether calls are running.
 */
export async function closeSilentCalls(): Promise<boolean> {
    const calls = await prismaClient.voiceCall.findMany({ where: running(new Date()) });
    const silent = calls.filter(call => Date.now() - call.seenAt.getTime() > SILENT_MS);
    for (let i = 0; i < silent.length; i += ASK_AT_ONCE) {
        await Promise.all(silent.slice(i, i + ASK_AT_ONCE).map(async call => {
            if (call.userId === null) return; // the account was deleted, so nobody can be asked about
            try {
                if (await isInVoice(call.userId, call.roomId)) await seen(call.id);
                else await close(call, lastMoment(call));
            } catch (e) {
                console.error('LiveKit did not say who is in a call:', e instanceof Error ? e.message : e);
            }
        }));
    }
    return calls.length > 0;
}

let nextLook: ReturnType<typeof setTimeout> | undefined;
/** Every minute, but only while there are calls: the database may sleep when nobody needs it. */
function lookLater(): void {
    nextLook ??= setTimeout(() => {
        nextLook = undefined;
        closeSilentCalls().then(more => { if (more) lookLater(); }, e => console.error('Could not look after the voice calls:', e instanceof Error ? e.message : e));
    }, MINUTE).unref();
}

/** Each person is in one call at a time, so whatever they started before is over now. */
async function endOwnCalls({ userId, roomId }: VoiceStart): Promise<void> {
    const calls = await prismaClient.voiceCall.findMany({ where: { userId, ...running(new Date()) } });
    for (const call of calls) {
        // In the same room LiveKit replaces their old connection by the new one, and the others stay in the call
        if (call.roomId !== roomId) {
            await takeOutOfVoice(userId, call.roomId).catch(e => {
                console.error('LiveKit did not end the call in another room:', e instanceof Error ? e.message : e);
                throw new HttpError(502, 'The voice service did not answer. Try again in a moment.');
            });
        }
        await close(call, lastMoment(call));
    }
}

type Database = Pick<typeof prismaClient, '$queryRaw' | 'voiceCall'>;

async function usedMinutes(db: Database, userId: string, now: Date): Promise<Used> {
    const [used] = await db.$queryRaw<Used[]>`
        SELECT COALESCE(SUM("minutes"), 0)::int AS "all",
            COALESCE(SUM("minutes") FILTER (WHERE "kind" = 'PRACTICE'), 0)::int AS "practice",
            COALESCE(SUM("minutes") FILTER (WHERE "kind" = 'PRACTICE' AND "startedAt" >= ${inUtc(dayOf(now))}), 0)::int AS "practiceToday",
            COALESCE(SUM("minutes") FILTER (WHERE "kind" = 'PRACTICE' AND "startedAt" >= ${inUtc(dayOf(now))} AND "userId" = ${userId}), 0)::int AS "mine"
        FROM "VoiceCall" WHERE "startedAt" >= ${inUtc(monthOf(now))} AND "kind" <> 'OWNER'`;
    return used!;
}

const isFree = (userId: string, interview: VoiceStart['interview']) => isUnlimited(userId) || (!!interview && isUnlimited(interview.adminId));
const monthLeft = (used: Used, free: boolean) => free ? Infinity : perMonth() - used.all;

/** The calls of an interview whose time is not over, also of people who left. */
const callsOf = (db: Database, roomId: number | null, now: Date) => db.voiceCall.findMany({
    where: { roomId, kind: { not: 'PRACTICE' }, endsAt: { gt: now } }, orderBy: { endsAt: 'desc' }, select: { endsAt: true, endedAt: true }
});

/** Until when the AI can stay in an interview. null: the month has too little left. */
function interviewEnd(calls: { endsAt: Date }[], roundMinutes: number, left: number, now: Date): Date | null {
    // One end for everybody, also after a reload
    if (calls[0]) return calls[0].endsAt;
    const wanted = roundMinutes ? roundMinutes + AFTER_ROUND : LONGEST;
    // Two people are in the call
    const minutes = Math.min(wanted, LONGEST, Math.floor(left / 2));
    return minutes < SHORTEST ? null : new Date(now.getTime() + minutes * MINUTE);
}

/** For interviewers: how long the AI could stay in this interview if it came now, or how long a running call still has. */
export async function interviewMinutes(userId: string, roomId: number, interview: { adminId: string; roundMinutes: number }): Promise<{ minutes: number; again: Date | null }> {
    const now = new Date();
    const [used, calls] = await Promise.all([usedMinutes(prismaClient, userId, now), callsOf(prismaClient, roomId, now)]);
    const end = interviewEnd(calls, interview.roundMinutes, monthLeft(used, isFree(userId, interview)), now);
    return end ? { minutes: Math.floor((end.getTime() - now.getTime()) / MINUTE), again: null } : { minutes: 0, again: againAfter('month', now) };
}

/** null when this person started another call at the same moment. */
async function reserve({ userId, roomId, interview }: VoiceStart): Promise<StartedCall | NoMinutes | null> {
    return prismaClient.$transaction(async tx => {
        await holdAccount(tx, userId);
        // From here on all starts wait for each other. Otherwise many at once could get past a limit.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('voice-minutes'))`;
        const now = new Date();
        if (await tx.voiceCall.count({ where: { userId, ...running(now) } })) return null;

        const used = await usedMinutes(tx, userId, now);
        const free = isFree(userId, interview);
        const refuse = (limit: Limit): NoMinutes => ({ limit, again: againAfter(limit, now) });
        const start = (endsAt: Date): Promise<StartedCall> => tx.voiceCall.create({
            data: {
                userId, roomId, endsAt, startedAt: now, seenAt: now, minutes: minutesFrom(now, endsAt),
                kind: free ? 'OWNER' : interview ? 'INTERVIEW' : 'PRACTICE'
            },
            select: { id: true, endsAt: true }
        });

        if (!interview) {
            const { minutes, limit } = free ? { minutes: LONGEST, limit: 'person' as const } : practiceLeft(used, now);
            return minutes < SHORTEST ? refuse(limit) : start(new Date(now.getTime() + Math.min(minutes, LONGEST) * MINUTE));
        }

        const left = monthLeft(used, free);
        const calls = await callsOf(tx, roomId, now);
        const end = interviewEnd(calls, interview.roundMinutes, left, now);
        // The first start made sure that there is enough for two
        const isExtra = calls.filter(call => !call.endedAt).length > 1;
        return !end || (isExtra && minutesFrom(now, end) > left) ? refuse('month') : start(end);
    }, { maxWait: 10_000, timeout: 20_000 });
}

/** Keeps the time of the whole call free, so that somebody else cannot use it up. */
export async function startVoiceCall(start: VoiceStart): Promise<StartedCall | NoMinutes> {
    await closeSilentCalls();
    for (let attempt = 1; attempt <= 3; attempt++) {
        await endOwnCalls(start);
        const result = await reserve(start);
        if (!result) continue;
        lookLater();
        return result;
    }
    throw new HttpError(409, 'You have just started the voice in another window. Try again in a moment.');
}

/** For a call that nobody could join. */
export const cancelVoiceCall = (id: string) => prismaClient.voiceCall.deleteMany({ where: { id } });

/** The browser is still there. null when the call is over: it left, its time is up, or the same person started another one. */
export async function noteVoiceCall(id: string, userId: string, left: boolean): Promise<{ roomId: number | null; endsAt: Date } | null> {
    const now = new Date();
    const call = await prismaClient.voiceCall.findFirst({ where: { id, userId, ...running(now) } });
    if (!call) return null;
    await (left ? close(call, now) : seen(id));
    lookLater();
    return { roomId: call.roomId, endsAt: call.endsAt };
}

/** Only this month counts. */
export async function forgetOldVoiceCalls(): Promise<void> {
    const now = new Date();
    await prismaClient.voiceCall.deleteMany({ where: { startedAt: { lt: monthOf(now) }, endsAt: { lt: now } } });
}
