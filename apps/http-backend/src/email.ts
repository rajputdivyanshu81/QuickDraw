/**
 * SERVER ONLY. Sends email through Brevo, or through Amazon SES when EMAIL_PROVIDER=ses (ADR 039).
 * https://developers.brevo.com/reference/send-transac-email
 */
import { createHash } from 'node:crypto';
import { prismaClient } from '@repo/db/client';

const TIMEOUT_MS = 8_000;
/** For each account and day. Brevo's free plan sends 300 a day for everyone together. */
export const DAILY_EMAILS = 20;

const from = () => process.env.EMAIL_FROM?.trim() ?? '';
const usesSes = () => process.env.EMAIL_PROVIDER?.trim().toLowerCase() === 'ses';
export const hasBrevo = () => !!process.env.BREVO_API_KEY?.trim();
/** Without a key and a sender, nothing about email is offered anywhere. SES needs no key: the server itself is allowed to use it. */
export const isEmailReady = () => (usesSes() ? !!process.env.AWS_REGION?.trim() : hasBrevo()) && from().includes('@');

/** Where links in an email go. Never taken from a request, which could then put any link in our email. */
export const siteUrl = () => (process.env.SITE_URL?.trim() || 'https://quick-draw-ai.vercel.app').replace(/\/+$/, '');

function brevo(method: string, path: string, body?: unknown) {
    // Another address is for tests
    const base = (process.env.BREVO_API_URL?.trim() || 'https://api.brevo.com/v3').replace(/\/+$/, '');
    return fetch(`${base}${path}`, {
        method,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
            'api-key': process.env.BREVO_API_KEY!.trim(),
            accept: 'application/json',
            ...(body !== undefined && { 'content-type': 'application/json' })
        },
        ...(body !== undefined && { body: JSON.stringify(body) })
    });
}

/** The answer can repeat the address, so only its code goes into the log. */
const codeOf = async (res: Response) => String(((await res.json().catch(() => null)) as { code?: unknown } | null)?.code ?? 'no code');

export class EmailError extends Error {
    /**
     * `maybeSent`: no answer came, so it may have gone out.
     * `never`: trying again would not help. "blocked" is an address that we must not write to any more.
     */
    constructor(reason: string, readonly maybeSent: boolean, readonly never?: 'blocked' | 'refused') {
        super(reason);
    }
}

export interface Email {
    to: string;
    subject: string;
    text: string;
    /** At most 72 hours ahead, which is as long as Brevo keeps an email. Always through Brevo, because SES sends at once. */
    scheduled?: { at: Date; batch: string };
}

/** Brevo fills in {{ }} and {% %} itself, and people write titles and notes. */
const plain = (text: string) => text.replace(/\{(?=[{%])/g, '{ ');

type Ses = { client: import('@aws-sdk/client-sesv2').SESv2Client; Send: typeof import('@aws-sdk/client-sesv2').SendEmailCommand };
let ses: Promise<Ses> | undefined;
/** Loaded only when it is used, so that a small server with Brevo does not carry it. */
const sesClient = () => ses ??= import('@aws-sdk/client-sesv2').then(({ SESv2Client, SendEmailCommand }) => ({
    // One try: a second one by itself, after no answer came, could send the email twice
    client: new SESv2Client({ region: process.env.AWS_REGION?.trim(), maxAttempts: 1 }), Send: SendEmailCommand
}));
/** The request did not leave, so nothing was sent. */
const NOT_LEFT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'CredentialsProviderError'];

async function sendWithSes({ to, subject, text }: Email): Promise<void> {
    await refuseBlocked(to);
    const { client, Send } = await sesClient();
    const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
    try {
        await client.send(new Send({
            FromEmailAddress: `Hackerrank <${from()}>`,
            Destination: { ToAddresses: [to] },
            Content: { Simple: { Subject: utf8(subject.replace(/\s+/g, ' ')), Body: { Text: utf8(text) } } },
            // Bounces and complaints are reported through this set
            ConfigurationSetName: process.env.SES_CONFIGURATION_SET?.trim() || undefined
        }), { abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
        const { name = 'unknown', code, $metadata } = e as { name?: string; code?: string; $metadata?: { httpStatusCode?: number } };
        const status = $metadata?.httpStatusCode;
        // As with Brevo, the message of an error can hold the address, so only its name goes into the log
        if (status) throw new EmailError(`SES answered ${status} ${name}`, false, ['MessageRejected', 'BadRequestException'].includes(name) ? 'refused' : undefined);
        throw new EmailError(`no answer from SES (${code ?? name})`, !NOT_LEFT.includes(code ?? name));
    }
}

/** A hash is enough to know an address again, and nobody can read a list of addresses in the database. */
const hashOf = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
const BLOCK_DAYS = 365;

/** SES closes the account of someone who goes on writing to addresses that do not exist or do not want it. */
export async function blockEmails(emails: string[], reason: 'bounce' | 'complaint'): Promise<void> {
    await prismaClient.blockedEmail.createMany({ data: emails.map(email => ({ hash: hashOf(email), reason })), skipDuplicates: true });
    // An address can work again, or belong to somebody else by then
    await prismaClient.blockedEmail.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - BLOCK_DAYS * 86_400_000) } } });
}

const isTheirs = (emails: string[]) => ({ where: { hash: { in: emails.map(hashOf) } } });
export const blocksOf = (emails: string[]) => prismaClient.blockedEmail.findMany({ ...isTheirs(emails), select: { reason: true, createdAt: true } });
export const forgetBlocks = async (emails: string[]) => { await prismaClient.blockedEmail.deleteMany(isTheirs(emails)); };

/** Only SES tells us about these. With Brevo nothing is looked up, because Brevo keeps such a list itself. */
export async function refuseBlocked(email: string): Promise<void> {
    if (usesSes() && (await blocksOf([email])).length) throw new EmailError('this address sent our email back or complained', false, 'blocked');
}

/** Resolves when the service has accepted it. That does not mean that it arrived. */
export async function sendEmail(email: Email): Promise<void> {
    const { to, subject, text, scheduled } = email;
    if (usesSes() && !scheduled) return sendWithSes(email);
    let res: Response;
    try {
        res = await brevo('POST', '/smtp/email', {
            sender: { name: 'Hackerrank', email: from() },
            to: [{ email: to }],
            subject: plain(subject.replace(/\s+/g, ' ')),
            textContent: plain(text),
            ...(scheduled && { scheduledAt: scheduled.at.toISOString(), batchId: scheduled.batch })
        });
    } catch (e) {
        throw new EmailError(`no answer from Brevo (${e instanceof Error ? e.name : 'unknown'})`, true);
    }
    if (!res.ok) throw new EmailError(`Brevo answered ${res.status} ${await codeOf(res)}`, false, res.status === 400 ? 'refused' : undefined);
    await res.body?.cancel().catch(() => {});
}

const RETRY_MS = [500, 1500];
/** At the start of a batch that waits at EventBridge Scheduler. What comes from there is checked when it is due, so there is nothing to take back. */
export const AWS_BATCH = 'aws-';

/** Takes back what is still waiting in a batch. false when it could not be done, so it has to be tried again. */
export async function cancelBatch(batch: string): Promise<boolean> {
    if (batch.startsWith(AWS_BATCH)) return true;
    if (!hasBrevo()) {
        // Also long after a move to SES, for interviews of the past. Without this, nobody with one could delete their account.
        console.warn('There is no key for Brevo any more, so a batch of reminders was not taken back.');
        return true;
    }
    let reason = '';
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await brevo('DELETE', `/smtp/email/${encodeURIComponent(batch)}`);
            // 404: nothing is waiting any more. 400: it cannot be taken back, and asking again would not change that.
            if (res.ok || res.status === 404) return true;
            reason = `${res.status} ${await codeOf(res)}`;
            if (res.status === 400) {
                console.warn('Brevo refused to take back a batch of reminders:', reason);
                return true;
            }
        } catch (e) {
            reason = e instanceof Error ? e.name : 'unknown';
        }
        if (attempt === RETRY_MS.length) break;
        await new Promise(resolve => setTimeout(resolve, RETRY_MS[attempt]));
    }
    console.error('Could not take back a batch of reminders:', reason);
    return false;
}

const today = () => new Date(new Date().toISOString().slice(0, 10));
const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** Counts one email for this person. false when they have none left today. */
export async function countDailyEmail(userId: string): Promise<boolean> {
    const day = today();
    for (let attempt = 0; attempt < 2; attempt++) {
        // One step, so that many requests at once cannot get past the limit
        const { count } = await prismaClient.emailUse.updateMany({
            where: { userId, day, count: { lt: DAILY_EMAILS } }, data: { count: { increment: 1 } }
        });
        if (count) return true;
        try {
            await prismaClient.emailUse.create({ data: { userId, day, count: 1 } });
            return true;
        } catch (e) {
            // There is a row: the limit is reached, or another request has just made it
            if (errorCode(e) !== 'P2002') throw e;
        }
    }
    return false;
}

/** For an email that was surely not sent. */
export async function returnDailyEmail(userId: string, db: Pick<typeof prismaClient, 'emailUse'> = prismaClient): Promise<void> {
    await db.emailUse.updateMany({ where: { userId, day: today(), count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

export async function forgetOldEmailCounts(): Promise<void> {
    await prismaClient.emailUse.deleteMany({ where: { day: { lt: today() } } });
}
