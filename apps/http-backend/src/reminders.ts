/**
 * SERVER ONLY. Reminders one day and one hour before an interview.
 *
 * Our server may be asleep, so Brevo keeps the emails and sends them on time, for 72 hours at most.
 * `Interview.reminderBatch` is what Brevo has now. `Interview.oldReminders` is what it must not send any more.
 *
 * With the settings for EventBridge Scheduler (ADR 039), only the time waits there, and the worker writes the email
 * when it is due. Such a batch starts with "aws-". An interview stays with the service that has its batch until its
 * plan changes, so nobody is reminded twice or not at all after the settings changed in either direction.
 */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { REMINDERS, REMINDER_GAP_MS, calledIn, fullWhen, remindersLeft } from '@repo/common/invitation';
import { prismaClient } from '@repo/db/client';
import { AWS_BATCH, EmailError, cancelBatch, forgetOldEmailCounts, hasBrevo, isEmailReady, sendEmail, siteUrl, type Email } from './email.js';
import { HttpError, handle } from './http.js';
import { isSchedulerReady, scheduleReminder } from './scheduler.js';
import { verifiedEmails } from './verified-emails.js';
import { limitOf } from './shared.js';

/** Both reminders of an interview are handed over together, so its start has to be this near. */
const HAND_OVER_MS = 72 * 60 * 60_000;
const LAST_REMINDER_MS = REMINDERS[REMINDERS.length - 1]!.before;
const MAX_PER_RUN = 500;
const AT_ONCE = 5;

export const FOOTER = '\n\nHackerrank sent this because an interview was planned with this email address. If you do not expect it, ignore it. Replies do not reach the interviewer.';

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

const MINUTE = 60_000;
/** Also what is scheduled already, because doing it twice makes one. */
const scheduleAll = (interviewId: number, batch: string, startsAt: Date, left: readonly { before: number }[]) => Promise.all(left.map(({ before }) =>
    scheduleReminder({ interviewId, batch, before: before / MINUTE }, new Date(startsAt.getTime() - before))));

/** Makes Brevo or the Scheduler hold exactly the reminders this interview needs. false when something has to be tried again. */
export async function syncReminders(id: number): Promise<boolean> {
    if (!isEmailReady()) return true;
    const row = await prismaClient.interview.findUnique({ where: { id }, select: planFields });
    if (!row) return true;
    const cleaned = await cancelOld(id, row.oldReminders);

    const { startsAt, candidateEmail, title, timeZone } = row;
    const now = Date.now();
    const left = remindersLeft(startsAt, now);
    if (row.reminderBatch || !startsAt || !candidateEmail || !left.length || startsAt.getTime() > now + HAND_OVER_MS) return cleaned;
    const onAws = isSchedulerReady();
    // SES cannot keep an email. The daily run complains about this.
    if (!onAws && !hasBrevo()) return cleaned;

    // Before the claim. Handing over only the candidate's reminders would be final, so without an answer we try again later.
    const { adminId } = row.room;
    // The Scheduler needs no address, so there we ask when the reminder is due
    const hostEmails = onAws ? [] : await verifiedEmails(adminId) ?? await verifiedEmails(adminId);
    if (!hostEmails) return false;
    const host = hostEmails[0];

    // First come, first served: a second run or a change of plan at the same moment finds nothing to do
    const batch = `${onAws ? AWS_BATCH : ''}${randomUUID()}`;
    const { count } = await prismaClient.interview.updateMany({
        // Only after an emailed invitation, which is counted. So nobody can make us write to strangers for free.
        where: { id, ...waiting, reminderBatch: null, invitedAt: { not: null }, startsAt, candidateEmail, title },
        data: { reminderBatch: batch, ...(onAws && { remindersSent: [] }) }
    });
    if (count === 0) return cleaned;

    const emails = onAws ? [] : left.flatMap(({ name, before }): Email[] => {
        const texts = reminderTexts(name, { title, startsAt, timeZone, candidateEmail });
        const scheduled = { at: new Date(startsAt.getTime() - before), batch };
        return [{ to: candidateEmail, ...texts.candidate, scheduled }, ...(host ? [{ to: host, ...texts.interviewer, scheduled }] : [])];
    });
    let failed = false;
    try {
        if (onAws) await scheduleAll(id, batch, startsAt, left);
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

const DueReminderSchema = z.object({ interviewId: z.number().int(), batch: z.string().startsWith(AWS_BATCH), before: z.number().int() });
/** From then on, "in one hour" would be wrong. */
const LATE_MS = 10 * MINUTE;

/**
 * Sends a reminder that is due, with the plan as it is now. It throws when it should be tried again. The same message
 * can arrive twice, also on two servers at once, so each email is claimed in the database just before it is sent.
 * If a server stops between the claim and the answer of the email service, nobody knows whether that one went out.
 * Then it is not sent again: a reminder that is missing is better than a stranger who gets it many times.
 */
export async function sendDueReminder(message: unknown): Promise<void> {
    const { interviewId: id, batch, before } = DueReminderSchema.parse(message);
    const row = await prismaClient.interview.findFirst({
        where: { id, ...waiting, reminderBatch: batch, invitedAt: { not: null } }, select: { ...planFields, remindersSent: true }
    });
    const nth = REMINDERS.findIndex(r => r.before === before * MINUTE);
    if (!row?.startsAt || !row.candidateEmail || nth < 0) return;
    const { startsAt, candidateEmail, title } = row;
    const now = Date.now(), due = startsAt.getTime() - before * MINUTE;
    // Our queue was stuck for long. The next reminder is about to come, or the interview has started.
    if (now >= startsAt.getTime() - (REMINDERS[nth + 1]?.before ?? 0)) return console.warn('A reminder came too late, so it was not sent.');
    const { name } = REMINDERS[nth]!;
    const texts = reminderTexts(now > due + LATE_MS ? `less than ${name}` : name, { ...row, startsAt, candidateEmail });

    const send = async (who: 'candidate' | 'interviewer', to: string) => {
        const key = `${before}-${who}`;
        const { count } = await prismaClient.interview.updateMany({
            where: { id, ...waiting, invitedAt: { not: null }, reminderBatch: batch, startsAt, candidateEmail, title, NOT: { remindersSent: { has: key } } },
            data: { remindersSent: { push: key } }
        });
        if (!count) return;
        try {
            await sendEmail({ to, ...texts[who] });
        } catch (e) {
            console.error('Could not send a reminder:', e instanceof Error ? e.message : e);
            if (e instanceof EmailError && (e.maybeSent || e.never)) return;
            await prismaClient.$executeRaw`UPDATE "Interview" SET "remindersSent" = array_remove("remindersSent", ${key}) WHERE "id" = ${id} AND "reminderBatch" = ${batch}`;
            throw e;
        }
    };
    // The candidate does not have to wait for the login service, and one failure does not stop the other email
    const results = await Promise.allSettled([
        send('candidate', candidateEmail),
        (async () => {
            if (row.remindersSent.includes(`${before}-interviewer`)) return;
            const emails = await verifiedEmails(row.room.adminId);
            if (!emails) throw new Error('The login service did not answer');
            if (emails[0]) await send('interviewer', emails[0]);
        })()
    ]);
    const failed = results.find(r => r.status === 'rejected');
    if (failed) throw failed.reason;
}

/** For a server that stopped after it claimed a batch and before it made the schedules. */
async function scheduleAgain(): Promise<number> {
    if (!isSchedulerReady()) return 0;
    const now = Date.now();
    const rows = await prismaClient.interview.findMany({
        where: { ...waiting, invitedAt: { not: null }, reminderBatch: { startsWith: AWS_BATCH }, startsAt: { gt: new Date(now + LAST_REMINDER_MS) } },
        orderBy: { startsAt: 'asc' }, take: MAX_PER_RUN, select: { id: true, startsAt: true, reminderBatch: true }
    });
    let failed = 0;
    for (let i = 0; i < rows.length; i += AT_ONCE) {
        await Promise.all(rows.slice(i, i + AT_ONCE).map(({ id, startsAt, reminderBatch }) =>
            // Not those that were left out because the invitation had just come
            scheduleAll(id, reminderBatch!, startsAt!, remindersLeft(startsAt, now)).catch(e => {
                failed++;
                console.error('Could not schedule the reminders of an interview:', e instanceof Error ? e.name : 'unknown');
            })));
    }
    return failed;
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
    failed += await scheduleAgain();
    if (!isSchedulerReady() && !hasBrevo()) {
        console.error('Nobody is reminded: SES cannot keep an email until it is due, and EventBridge Scheduler is not set up.');
        failed++;
    }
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
    router.use(limitOf('reminders', { windowMs: 60_000, limit: 20, skip: knowsSecret, keyGenerator: () => 'all', message: { message: 'Too many attempts' } }));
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
