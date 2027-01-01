/**
 * Nobody has a limit for talking with the AI interviewer. But a LiveKit plan has a number of minutes a month for all people
 * together, and LiveKit lets nobody in when they are used up. So we count them too, to say it before a start.
 * See docs/decisions/051-voice-minutes.md.
 */
import { prismaClient } from '@repo/db/client';
import { holdAccount } from '@repo/db/user-sync';
import { isInVoice, takeOutOfVoice } from './ai-interviewer.js';
import { HttpError } from './http.js';

const MINUTE = 60_000;
/** Ends a call that everybody forgot. Whoever still needs it then can start again, and every start gets the whole time. */
const LONGEST_MS = 4 * 60 * MINUTE;
/** Practice cannot start any more when this part of the month is used up. The rest is there for interviews. */
const FOR_PRACTICE = 3 / 4;
/** A browser says every minute that it is still there. When it was silent for this long, we ask LiveKit. */
const SILENT_MS = 3 * MINUTE;
const ASK_AT_ONCE = 10;

/** What the LiveKit plan has for a month. No end without the setting, as with a LiveKit server of our own. */
function perMonth(): number {
    // Read when it is needed: the settings from .env are not there yet while the files load
    const text = process.env.VOICE_MINUTES_PER_MONTH?.trim();
    const minutes = Number(text);
    return text && minutes >= 0 ? minutes : Infinity;
}

/** The first moment of a month in UTC, for everybody. */
const monthOf = (now: Date, later = 0) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + later, 1));
/** Whole minutes, so that we rather count too many. */
const minutesFrom = (start: Date, end: Date) => Math.max(1, Math.ceil((end.getTime() - start.getTime()) / MINUTE));

export interface VoiceStart {
    userId: string;
    /** null for a call without a room. */
    roomId: number | null;
    /** false when somebody practises. */
    isInterview: boolean;
}
export interface StartedCall { id: string; endsAt: Date }
/** The minutes of this month are used up. New ones come then. */
export interface NoMinutes { again: Date }

const running = (now: Date) => ({ endedAt: null, endsAt: { gt: now } });
interface Row { id: string; startedAt: Date; seenAt: Date; endsAt: Date }

/** When somebody left who did not say so: before the next sign was due. */
const lastMoment = ({ seenAt, endsAt }: Row) => new Date(Math.min(seenAt.getTime() + MINUTE, endsAt.getTime(), Date.now()));

/** They are still there, so what they used grows. */
async function seen({ id, startedAt }: Row): Promise<void> {
    const now = new Date();
    await prismaClient.voiceCall.updateMany({ where: { id, endedAt: null }, data: { seenAt: now, minutes: minutesFrom(startedAt, now) } });
}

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
                if (await isInVoice(call.userId, call.roomId)) await seen(call);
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

async function whenAgain(db: Pick<typeof prismaClient, 'voiceCall'>, { userId, roomId, isInterview }: VoiceStart, now: Date): Promise<Date | null> {
    const most = perMonth() * (isInterview ? 1 : FOR_PRACTICE);
    if (most === Infinity) return null;
    const { _sum: { minutes } } = await db.voiceCall.aggregate({ _sum: { minutes: true }, where: { startedAt: { gte: monthOf(now) } } });
    if ((minutes ?? 0) < most) return null;
    // Nobody is shut out in the middle: neither after a reload, nor because the others in the interview came first
    const isUnderWay = await db.voiceCall.count({ where: { roomId, ...(roomId === null && { userId }), endsAt: { gt: now } } });
    return isUnderWay ? null : monthOf(now, 1);
}

/** When new minutes come, if this person cannot start now. null: they can. */
export const noMinutesUntil = (start: VoiceStart) => whenAgain(prismaClient, start, new Date());

/** null when this person started another call at the same moment. */
async function begin(start: VoiceStart): Promise<StartedCall | NoMinutes | null> {
    const { userId, roomId } = start;
    return prismaClient.$transaction(async tx => {
        await holdAccount(tx, userId, true);
        const now = new Date();
        if (await tx.voiceCall.count({ where: { userId, ...running(now) } })) return null;

        const again = await whenAgain(tx, start, now);
        return again ? { again } : tx.voiceCall.create({
            data: { userId, roomId, startedAt: now, seenAt: now, endsAt: new Date(now.getTime() + LONGEST_MS), minutes: 1 },
            select: { id: true, endsAt: true }
        });
    });
}

export async function startVoiceCall(start: VoiceStart): Promise<StartedCall | NoMinutes> {
    for (let attempt = 1; attempt <= 3; attempt++) {
        await endOwnCalls(start);
        const result = await begin(start);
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
    await (left ? close(call, now) : seen(call));
    lookLater();
    return { roomId: call.roomId, endsAt: call.endsAt };
}

/** Only this month counts. */
export async function forgetOldVoiceCalls(): Promise<void> {
    const now = new Date();
    await prismaClient.voiceCall.deleteMany({ where: { startedAt: { lt: monthOf(now) }, endsAt: { lt: now } } });
}
