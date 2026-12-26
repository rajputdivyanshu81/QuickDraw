/**
 * SERVER ONLY. Amazon SES reports emails that came back, and complaints, through an SNS topic that calls us (ADR 039).
 * Anybody can call this address, so nothing in a message is believed before its signature was checked.
 * https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message-verify-message-signature.html
 */
import { X509Certificate, verify, type KeyObject } from 'node:crypto';
import express, { Router } from 'express';
import { z } from 'zod';
import { blockEmails } from './email.js';
import { HttpError, handle, parse } from './http.js';

const TIMEOUT_MS = 5_000;
const MAX_KEYS = 10;

const text = z.string().max(300_000);
const SnsSchema = z.object({
    Type: z.enum(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation']),
    MessageId: text, TopicArn: text, Message: text, Timestamp: text, Subject: text.nullish(), Token: text.optional(), SubscribeURL: text.optional(),
    SignatureVersion: z.enum(['1', '2']), Signature: text, SigningCertURL: text
});
type SnsMessage = z.infer<typeof SnsSchema>;

const recipients = z.array(z.object({ emailAddress: z.string() }));
const EventSchema = z.object({
    // The first with a configuration set, the second without one
    eventType: z.string().optional(), notificationType: z.string().optional(),
    bounce: z.object({ bounceType: z.string(), bouncedRecipients: recipients }).optional(),
    complaint: z.object({ complainedRecipients: recipients, complaintFeedbackType: z.string().nullish() }).optional()
});

const ourTopics = () => (process.env.EMAIL_EVENTS_TOPIC_ARN ?? '').split(',').map(arn => arn.trim()).filter(Boolean);

/** Only SNS itself, in the region of our topic. Anyone can put a certificate into a bucket at amazonaws.com. */
function snsUrl(address: string | undefined, topic: string): URL {
    const url = URL.canParse(address ?? '') ? new URL(address!) : null;
    if (url?.origin !== `https://sns.${topic.split(':')[3]}.amazonaws.com` || url.username || url.password) throw new HttpError(403, 'Not allowed');
    return url;
}

const keys = new Map<string, KeyObject>();
async function keyAt(url: URL): Promise<KeyObject> {
    const known = keys.get(url.href);
    if (known) return known;
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
    if (!res.ok) throw new Error(`SNS answered ${res.status} for its certificate`);
    const key = new X509Certificate(await res.text()).publicKey;
    if (keys.size >= MAX_KEYS) keys.clear();
    keys.set(url.href, key);
    return key;
}

async function checkSignature(message: SnsMessage): Promise<void> {
    // First, because it costs nothing: whoever does not know our topic cannot make us load anything
    if (!ourTopics().includes(message.TopicArn)) throw new HttpError(403, 'Not allowed');
    const url = snsUrl(message.SigningCertURL, message.TopicArn);
    if (!/^\/SimpleNotificationService-[\w-]+\.pem$/.test(url.pathname) || url.search) throw new HttpError(403, 'Not allowed');
    const fields = message.Type === 'Notification'
        ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'] as const
        : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'] as const;
    // A field that is not there is left out, with its name
    const signed = fields.filter(name => typeof message[name] === 'string').map(name => `${name}\n${message[name]}\n`).join('');
    const algorithm = message.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256';
    if (!verify(algorithm, Buffer.from(signed), await keyAt(url), Buffer.from(message.Signature, 'base64'))) throw new HttpError(403, 'Not allowed');
}

/** `Asha <asha@x.test>` in some reports */
const addressIn = (text: string) => /<([^<>]+)>\s*$/.exec(text)?.[1] ?? text;

async function readEvent(message: string): Promise<void> {
    let json: unknown;
    try {
        json = JSON.parse(message);
    } catch {
        return; // SES tries out a new topic with a sentence
    }
    const { success, data } = EventSchema.safeParse(json);
    if (!success) return console.warn('SES reported something that we cannot read.');
    const type = data.eventType ?? data.notificationType;
    // "Transient" is a full mailbox or an answer from someone on holiday
    if (type === 'Bounce' && data.bounce?.bounceType === 'Permanent') {
        await blockEmails(data.bounce.bouncedRecipients.map(r => addressIn(r.emailAddress)), 'bounce');
    }
    if (type === 'Complaint' && data.complaint && data.complaint.complaintFeedbackType !== 'not-spam') {
        await blockEmails(data.complaint.complainedRecipients.map(r => addressIn(r.emailAddress)), 'complaint');
    }
}

/** Whatever fails here answers with an error, and then SNS tries again. */
export function createEmailEventsRouter(): Router {
    const router = Router();
    // SNS sends JSON and calls it text
    router.post('/', express.text({ type: () => true, limit: '300kb' }), handle(async req => {
        if (!ourTopics().length) throw new HttpError(404, 'Not found');
        let json: unknown;
        try {
            // application/json was read before it came here
            json = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
        } catch {
            throw new HttpError(400, 'Incorrect inputs');
        }
        const message = parse(SnsSchema, json);
        await checkSignature(message);
        if (message.Type === 'Notification') {
            await readEvent(message.Message);
        } else if (message.Type === 'SubscriptionConfirmation') {
            const res = await fetch(snsUrl(message.SubscribeURL, message.TopicArn), { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
            if (!res.ok) throw new HttpError(502, 'SNS did not confirm');
            console.log('SNS now tells this server about emails that come back.');
        } else {
            console.warn('SNS will not tell this server about emails that come back any more.');
        }
        return { ok: true };
    }));
    return router;
}
