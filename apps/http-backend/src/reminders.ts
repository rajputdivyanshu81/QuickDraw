/**
 * SERVER ONLY. Reminders one day and one hour before an interview.
 *
 * Our server may be asleep, so Brevo keeps the emails and sends them on time, for 72 hours at most.
 * `Interview.reminderBatch` is what Brevo has now. `Interview.oldReminders` is what it must not send any more.
 */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { REMINDERS, REMINDER_GAP_MS, calledIn, fullWhen, remindersLeft } from '@repo/common/invitation';
import { prismaClient } from '@repo/db/client';
import { cancelBatch, forgetOldEmailCounts, isEmailReady, sendEmail, siteUrl, type Email } from './email.js';
import { HttpError, handle } from './http.js';
import { verifiedEmails } from './verified-emails.js';

/** Both reminders of an interview are handed over together, so its start has to be this near. */
const HAND_OVER_MS = 72 * 60 * 60_000;
const LAST_REMINDER_MS = REMINDERS[REMINDERS.length - 1]!.before;
const MAX_PER_RUN = 500;
const AT_ONCE = 5;

export const FOOTER = '\n\nQuickDraw sent this because an interview was planned with this email address. If you do not expect it, ignore it. Replies do not reach the interviewer.';

const waiting = { startedAt: null, endedAt: null, cancelledAt: null } as const;

function reminderTexts(name: string, { title, startsAt, timeZone, candidateEmail }: {
    title: string | null; startsAt: Date; timeZone: string | null; candidateEmail: string;
}) {
    const called = calledIn(title);
    const when = `When: ${fullWhen(startsAt.toISOString(), timeZone ?? 'UTC')}`;
    const subject = `Reminder: ${called}, in ${name}`;
    const page = `${siteUrl()}/interviews`;
    return {
        candidate: {
            subject,
            text: `Your interview starts in ${name}: ${called}.\n\n${when}\n\nYou find it here: ${page}\n`
                + `If you have not opened your invitation yet, use the link in that email first.${FOOTER}`
        },
        interviewer: {
            subject,
            text: `You interview ${candidateEmail} in ${name}: ${called}.\n\n${when}\n\nOpen it, move it or cancel it here: ${page}`
        }
    };
}

/** Takes the reminders of an interview out of use. Call syncReminders afterwards, which tells Brevo. */
export async function stopReminders(id: number): Promise<void> {
    const row = await prismaClient.interview.findUnique({ where: { id }, select: { reminderBatch: true } });
    if (row?.reminderBatch) await retire(id, row.reminderBatch);
}

const retire = (id: number, batch: string) => prismaClient.interview.updateMany({
    where: { id, reminderBatch: batch }, data: { reminderBatch: null, oldReminders: { push: batch } }
});

async function cancelOld(id: number, old: string[]): Promise<boolean> {
    if (!old.length) return true;
    const cancelled = await Promise.all(old.map(cancelBatch));
    const left = old.filter((_, i) => !cancelled[i]);
    // Only if the list is still the same. Otherwise the next run asks Brevo again, which does no harm.
    if (left.length < old.length) await prismaClient.interview.updateMany({ where: { id, oldReminders: { equals: old } }, data: { oldReminders: left } });
    return left.length === 0;
}

const planFields = { id: true, title: true, startsAt: true, candidateEmail: true, timeZone: true, reminderBatch: true, oldReminders: true, room: { select: { adminId: true } } } as const;

/** Makes Brevo hold exactly the reminders this interview needs. false when something has to be tried again. */
export async function syncReminders(id: number): Promise<boolean> {
    if (!isEmailReady()) return true;
    const row = await prismaClient.interview.findUnique({ where: { id }, select: planFields });
    if (!row) return true;
    const cleaned = await cancelOld(id, row.oldReminders);

    const { startsAt, candidateEmail, title, timeZone } = row;
    const now = Date.now();
    const left = remindersLeft(startsAt, now);
    if (row.reminderBatch || !startsAt || !candidateEmail || !left.length || startsAt.getTime() > now + HAND_OVER_MS) return cleaned;

    // Before the claim. Handing over only the candidate's reminders would be final, so without an answer we try again later.
    const { adminId } = row.room;
    const hostEmails = await verifiedEmails(adminId) ?? await verifiedEmails(adminId);
    if (!hostEmails) return false;
    const host = hostEmails[0];

    // First come, first served: a second run or a change of plan at the same moment finds nothing to do
    const batch = randomUUID();
    const { count } = await prismaClient.interview.updateMany({
        // Only after an emailed invitation, which is counted. So nobody can make us write to strangers for free.
        where: { id, ...waiting, reminderBatch: null, invitedAt: { not: null }, startsAt, candidateEmail, title }, data: { reminderBatch: batch }
    });
    if (count === 0) return cleaned;

    const emails = left.flatMap(({ name, before }): Email[] => {
        const texts = reminderTexts(name, { title, startsAt, timeZone, candidateEmail });
        const scheduled = { at: new Date(startsAt.getTime() - before), batch };
        return [{ to: candidateEmail, ...texts.candidate, scheduled }, ...(host ? [{ to: host, ...texts.interviewer, scheduled }] : [])];
    });
    let failed = false;
    try {
        for (const email of emails) await sendEmail(email);
    } catch (e) {
        failed = true;
        console.error('Could not hand over the reminders of an interview:', e instanceof Error ? e.message : e);
        await retire(id, batch);
    }
    // The plan changed while we were sending, or some of them failed: Brevo must forget all of this batch
    const after = await prismaClient.interview.findUnique({ where: { id }, select: { reminderBatch: true, oldReminders: true } });
    if (after?.reminderBatch !== batch) {
        if (after?.oldReminders.includes(batch)) return await cancelOld(id, after.oldReminders) && cleaned && !failed;
        // It was taken back before the last email reached Brevo
        const cancelled = await cancelBatch(batch);
        if (!cancelled) await prismaClient.interview.updateMany({ where: { id }, data: { oldReminders: { push: batch } } });
        return cancelled && cleaned && !failed;
    }
    return cleaned;
}

/** For after an answer was sent. Whatever fails here is tried again by the daily run. */
export const syncRemindersLater = (id: number, stop = false) => {
    if (!isEmailReady()) return;
    void (async () => {
        if (stop) await stopReminders(id);
        await syncReminders(id);
    })().catch(e => console.error('Could not update the reminders of an interview:', e instanceof Error ? e.message : e));
};

/** Once a day: hands over the reminders of the next three days, and tries again what failed. Running it twice is safe. */
export async function runReminders(): Promise<{ checked: number; failed: number; more: boolean }> {
    const now = Date.now();
    const later = new Date(now + LAST_REMINDER_MS);
    const rows = await prismaClient.interview.findMany({
        where: {
            OR: [
                { oldReminders: { isEmpty: false } },
                { ...waiting, reminderBatch: null, invitedAt: { not: null }, candidateEmail: { not: null }, startsAt: { gt: new Date(later.getTime() + REMINDER_GAP_MS), lte: new Date(now + HAND_OVER_MS) } },
                // Started early, or cancelled just before our server stopped
                { reminderBatch: { not: null }, startsAt: { gt: later }, OR: [{ startedAt: { not: null } }, { cancelledAt: { not: null } }, { invitedAt: null }] }
            ]
        },
        orderBy: { startsAt: 'asc' },
        take: MAX_PER_RUN + 1,
        select: { id: true, startedAt: true, cancelledAt: true, invitedAt: true, reminderBatch: true }
    });
    let failed = 0;
    const todo = rows.slice(0, MAX_PER_RUN);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let row = todo.shift(); row; row = todo.shift()) {
            try {
                if (row.reminderBatch && (row.startedAt || row.cancelledAt || !row.invitedAt)) await stopReminders(row.id);
                if (!await syncReminders(row.id)) failed++;
            } catch (e) {
                failed++;
                console.error('Could not update the reminders of an interview:', e instanceof Error ? e.message : e);
            }
        }
    }));
    await forgetOldEmailCounts();
    return { checked: Math.min(rows.length, MAX_PER_RUN), failed, more: rows.length > MAX_PER_RUN };
}

const digest = (text: string) => createHash('sha256').update(text).digest();

function knowsSecret(req: Request): boolean {
    const secret = process.env.REMINDER_SECRET?.trim();
    const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    // Compared as digests, which have one length, in a time that tells nothing about the secret
    return !!secret && timingSafeEqual(digest(given), digest(secret));
}

/** Only for the daily job on GitHub. It sends no address and learns none. `alsoOnceADay` says how much of its work is left. */
export function createRemindersRouter(alsoOnceADay: () => Promise<number> = async () => 0): Router {
    const router = Router();
    // One count for everybody without the secret. The job itself is never counted, so nobody can lock it out.
    router.use(rateLimit({ windowMs: 60_000, limit: 20, skip: knowsSecret, keyGenerator: () => 'all', standardHeaders: 'draft-7', legacyHeaders: false, message: { message: 'Too many attempts' } }));
    router.post('/run', handle(async (req, res) => {
        if (!knowsSecret(req)) throw new HttpError(403, 'Not allowed');
        // It must not keep the reminders from going out
        const notFinished = await alsoOnceADay().catch(e => {
            console.error('The other daily work failed:', e instanceof Error ? e.message : e);
            return 1;
        });
        if (!isEmailReady()) throw new HttpError(501, 'Email is not set up on this server');
        const { failed, ...rest } = await runReminders();
        const result = { ...rest, failed: failed + notFinished };
        // So that the job tries again
        if (result.failed) res.status(502);
        return result;
    }));
    return router;
}
