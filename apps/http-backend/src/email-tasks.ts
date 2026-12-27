/**
 * SERVER ONLY. Emails that a worker sends, so that no request waits for the email service and nothing is lost when a
 * server stops (ADR 039). Without RABBITMQ_URL and EMAIL_TASK_SECRET, whoever calls `queueEmail` sends it at once.
 *
 * An email is a row in EmailTask until it was sent. RabbitMQ only says "look at this row", and a sweep finds rows whose
 * message got lost. The row is encrypted: an invitation holds its link, of which we keep nothing else but a hash.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { invitationSubject, invitationText } from '@repo/common/invitation';
import { prismaClient } from '@repo/db/client';
import { EmailError, refuseBlocked, returnDailyEmail, sendEmail } from './email.js';
import { readSetup } from './problem.js';
import { putIntoQueue } from './rabbit.js';
import { FOOTER, syncRemindersLater } from './reminders.js';

/** After each failure we wait longer. After about an hour and a half we give up: by then somebody has to know. */
const PAUSES_MS = [10_000, 60_000, 5 * 60_000, 20 * 60_000, 60 * 60_000];
/** Longer than one try can take. A worker that died holds its email this long. */
const LEASE_MS = 2 * 60_000;
/** Then the message got lost, or the queue is long. One more does no harm. */
const ASK_AGAIN_MS = 2 * 60_000;
const PER_SWEEP = 100;
const MIN_SECRET = 32;

/** The link in an invitation, and what else is not saved with the interview. */
interface Link { url: string; expiresAt: string; videoCall: boolean; timeZone: string }
interface Text { subject: string; text: string }

/** What the email is about, so that nothing old is sent when the plan changed while it waited. */
export type EmailTask = {
    to: string;
    /** An earlier try got no answer, so it may have arrived. */
    maybeSent?: boolean;
} & (
    /** The text is made when it is sent. `invitedAt` is the claim of this invitation, and `before` what to put back when it fails. */
    | { kind: 'invitation'; interviewId: number; inviteId: string; invitedAt: string; before: string | null; userId: string; link: Link }
    | { kind: 'news'; interviewId: number; startsAt: string | null; cancelled: boolean } & Text
    | { kind: 'team'; teamId: number; inviteId: string; userId: string } & Text
);

let warned = false;
export function isQueueOn(): boolean {
    if (!process.env.RABBITMQ_URL?.trim()) return false;
    const isLong = (process.env.EMAIL_TASK_SECRET?.trim().length ?? 0) >= MIN_SECRET;
    if (!isLong && !warned) console.error(`EMAIL_TASK_SECRET needs at least ${MIN_SECRET} characters. Until then emails do not go through RabbitMQ.`);
    warned = !isLong;
    return isLong;
}

const key = () => Buffer.from(hkdfSync('sha256', process.env.EMAIL_TASK_SECRET!.trim(), 'quickdraw', 'email-task', 32));

/** The id belongs to it, so the text of one row cannot be put into another. */
function seal(id: string, task: EmailTask): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(id));
    const body = Buffer.concat([cipher.update(JSON.stringify(task)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

function unseal(id: string, sealed: string): EmailTask {
    const all = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(), all.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(id)).setAuthTag(all.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString()) as EmailTask;
}

export const invitationEmail = (interview: {
    title: string | null; startsAt: Date | null; candidateNotes: string | null; setup: unknown; room: { track: 'HLD' | 'LLD' | null };
}, link: Link): Text => ({
    subject: invitationSubject(interview),
    text: invitationText({
        ...link, interview: { ...interview, track: interview.room.track, roundMinutes: readSetup(interview.setup).roundMinutes, startsAt: interview.startsAt && interview.startsAt.toISOString() }
    }) + FOOTER
});

/** true when it will be sent, and false when there is no queue, so that the caller has to send it. */
export async function queueEmail(task: EmailTask): Promise<boolean> {
    if (!isQueueOn()) return false;
    // So that whoever asked for it hears it now
    await refuseBlocked(task.to);
    const id = randomUUID();
    await prismaClient.emailTask.create({ data: { id, body: seal(id, task), queuedAt: new Date() } });
    // It is saved, so nobody has to wait for this
    void putIntoQueue(id).then(async isIn => {
        if (!isIn) await prismaClient.emailTask.updateMany({ where: { id }, data: { queuedAt: null } });
    }).catch(() => {}); // the sweep finds it
    return true;
}

const interviewFields = {
    candidateEmail: true, startedAt: true, cancelledAt: true, invitedAt: true, startsAt: true, title: true, candidateNotes: true, setup: true, room: { select: { track: true } }
} as const;
const usable = (id: string) => ({ id, usedAt: null, expiresAt: { gt: new Date() } });

/** null when it is not true any more. Then a newer email says what is, or there is nobody to tell. */
async function contentOf(task: EmailTask): Promise<Text | null> {
    if (task.kind === 'team') return await prismaClient.teamInvite.findFirst({ where: usable(task.inviteId), select: { id: true } }) && task;
    const row = await prismaClient.interview.findUnique({ where: { id: task.interviewId }, select: interviewFields });
    if (task.kind === 'news') {
        // Its owner may have cancelled it and then deleted their account
        if (!row) return task.cancelled ? task : null;
        const isTrue = row.candidateEmail === task.to && (row.startsAt?.toISOString() ?? null) === task.startsAt
            && !!row.cancelledAt === task.cancelled && (task.cancelled || (!!row.invitedAt && !row.startedAt));
        return isTrue ? task : null;
    }
    if (!row || row.candidateEmail !== task.to || row.startedAt || row.cancelledAt || row.invitedAt?.toISOString() !== task.invitedAt) return null;
    const invite = await prismaClient.roomInvite.findFirst({ where: usable(task.inviteId), select: { expiresAt: true } });
    // The interview may have been moved while this waited
    return invite && invitationEmail(row, { ...task.link, expiresAt: invite.expiresAt.toISOString() });
}

/**
 * Links of a team to the same address stop once a new one went out, so that a failure does not leave them without any.
 * Never a newer one: the older email may have waited longer.
 */
export async function stopOlderInvites(db: Pick<typeof prismaClient, 'teamInvite'>, { teamId, inviteId, to }: { teamId: number; inviteId: string; to: string }): Promise<void> {
    const invite = await db.teamInvite.findUnique({ where: { id: inviteId }, select: { createdAt: true } });
    if (invite) await db.teamInvite.deleteMany({ where: { teamId, email: to, usedAt: null, createdAt: { lt: invite.createdAt } } });
}

/** Puts back what was saved because we thought it would be sent, so that the page does not say that somebody is invited. */
async function giveUp(id: string, task: EmailTask | null, maybeSent: boolean): Promise<void> {
    const notInvited = await prismaClient.$transaction(async tx => {
        const { count } = await tx.emailTask.deleteMany({ where: { id } });
        if (!count || !task || task.kind === 'news') return;
        let interviewId: number | undefined;
        if (task.kind === 'invitation') {
            const undone = await tx.interview.updateMany({ where: { id: task.interviewId, invitedAt: new Date(task.invitedAt) }, data: { invitedAt: task.before && new Date(task.before) } });
            if (undone.count && !task.before) interviewId = task.interviewId;
        }
        // It may have arrived, so its link stays good
        if (maybeSent) return interviewId;
        const where = { id: task.inviteId, usedAt: null };
        await (task.kind === 'team' ? tx.teamInvite.deleteMany({ where }) : tx.roomInvite.deleteMany({ where }));
        await returnDailyEmail(task.userId, tx);
        return interviewId;
    });
    // Brevo may have the reminders already, and would remind somebody who was never invited
    if (notInvited !== undefined) syncRemindersLater(notInvited, true);
    console.error(`An email was given up (task ${id}).`);
}

/**
 * Sends one email, if nobody else does it at this moment. false when it was given up.
 * Two workers never send the same one at once. If a worker dies after the email service took it and before the row is
 * gone, it is sent again after two minutes: an invitation that comes twice does less harm than one that never comes.
 */
export async function sendQueuedEmail(id: string): Promise<boolean> {
    const now = Date.now();
    const { count } = await prismaClient.emailTask.updateMany({
        where: { id, notBefore: { lte: new Date(now) } }, data: { notBefore: new Date(now + LEASE_MS), tries: { increment: 1 } }
    });
    const row = count ? await prismaClient.emailTask.findUnique({ where: { id }, select: { body: true, tries: true } }) : null;
    if (!row) return true; // sent, or somebody is at it, or it has to wait
    let task: EmailTask | null = null, content: Text | null;
    try {
        task = unseal(id, row.body);
        content = await contentOf(task);
        if (content) await sendEmail({ to: task.to, subject: content.subject, text: content.text });
    } catch (e) {
        console.error('Could not send an email of the queue:', e instanceof Error ? e.message : e);
        const pause = PAUSES_MS[row.tries - 1], maybeSent = !!task?.maybeSent || (e instanceof EmailError && e.maybeSent);
        if (pause === undefined || (e instanceof EmailError && e.never)) {
            await giveUp(id, task, maybeSent);
            return false;
        }
        const remember = task && maybeSent && { body: seal(id, { ...task, maybeSent }) };
        await prismaClient.emailTask.updateMany({ where: { id }, data: { notBefore: new Date(Date.now() + pause), queuedAt: null, ...remember } });
        return true;
    }
    const sent = task, went = !!content;
    await prismaClient.$transaction(async tx => {
        await tx.emailTask.deleteMany({ where: { id } });
        if (went && sent.kind === 'team') await stopOlderInvites(tx, sent);
    });
    return true;
}

/**
 * Finds emails whose pause is over, and those whose message got lost. Without RabbitMQ it sends them itself, so that a
 * broken queue only makes them slower. Gives back how many were given up.
 */
export async function sweepEmails(): Promise<number> {
    if (!isQueueOn()) return 0;
    const now = Date.now();
    const due = { notBefore: { lte: new Date(now) }, OR: [{ queuedAt: null }, { queuedAt: { lt: new Date(now - ASK_AGAIN_MS) } }] };
    const rows = await prismaClient.emailTask.findMany({ where: due, orderBy: { notBefore: 'asc' }, take: PER_SWEEP, select: { id: true } });
    let failed = 0, isAway = false;
    for (const { id } of rows) {
        const { count } = await prismaClient.emailTask.updateMany({ where: { id, ...due }, data: { queuedAt: new Date() } });
        if (!count) continue;
        // Asked once. While RabbitMQ is away, each question waits for seconds.
        isAway ||= !await putIntoQueue(id);
        if (isAway && !await sendQueuedEmail(id)) failed++;
    }
    return failed;
}
