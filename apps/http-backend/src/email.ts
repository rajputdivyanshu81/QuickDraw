/** SERVER ONLY. Sends email through Brevo. https://developers.brevo.com/reference/send-transac-email */
import { prismaClient } from '@repo/db/client';

const TIMEOUT_MS = 8_000;
/** For each account and day. Brevo's free plan sends 300 a day for everyone together. */
export const DAILY_EMAILS = 20;

const from = () => process.env.EMAIL_FROM?.trim() ?? '';
/** Without a key and a sender, nothing about email is offered anywhere. */
export const isEmailReady = () => !!process.env.BREVO_API_KEY?.trim() && from().includes('@');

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
    /** `maybeSent`: no answer came, so it may have gone out. */
    constructor(reason: string, readonly maybeSent: boolean) {
        super(reason);
    }
}

export interface Email {
    to: string;
    subject: string;
    text: string;
    /** At most 72 hours ahead, which is as long as Brevo keeps an email. */
    scheduled?: { at: Date; batch: string };
}

/** Brevo fills in {{ }} and {% %} itself, and people write titles and notes. */
const plain = (text: string) => text.replace(/\{(?=[{%])/g, '{ ');

/** Resolves when Brevo has accepted it. That does not mean that it arrived. */
export async function sendEmail({ to, subject, text, scheduled }: Email): Promise<void> {
    let res: Response;
    try {
        res = await brevo('POST', '/smtp/email', {
            sender: { name: 'QuickDraw', email: from() },
            to: [{ email: to }],
            subject: plain(subject.replace(/\s+/g, ' ')),
            textContent: plain(text),
            ...(scheduled && { scheduledAt: scheduled.at.toISOString(), batchId: scheduled.batch })
        });
    } catch (e) {
        throw new EmailError(`no answer from Brevo (${e instanceof Error ? e.name : 'unknown'})`, true);
    }
    if (!res.ok) throw new EmailError(`Brevo answered ${res.status} ${await codeOf(res)}`, false);
    await res.body?.cancel().catch(() => {});
}

const RETRY_MS = [500, 1500];

/** Takes back what is still waiting in a batch. false when it could not be done, so it has to be tried again. */
export async function cancelBatch(batch: string): Promise<boolean> {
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
export async function returnDailyEmail(userId: string): Promise<void> {
    await prismaClient.emailUse.updateMany({ where: { userId, day: today(), count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

export async function forgetOldEmailCounts(): Promise<void> {
    await prismaClient.emailUse.deleteMany({ where: { day: { lt: today() } } });
}
