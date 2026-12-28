import { createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The table of addresses that we do not write to. */
let blocked: { hash: string; reason: string; createdAt: Date }[] = [];
const db = vi.hoisted(() => ({ blockedEmail: { createMany: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() } }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));

/** A small SES. Status 0 gives no answer. */
let sent: any[], answer: { status: number; type?: string };
const ses = createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; }).on('end', () => {
        expect(req.url).toBe('/v2/email/outbound-emails');
        sent.push({ ...JSON.parse(body), signedBy: req.headers.authorization });
        if (answer.status === 0) return req.socket.destroy();
        res.writeHead(answer.status, { 'content-type': 'application/json', ...(answer.type && { 'x-amzn-errortype': answer.type }) })
            .end(answer.status === 200 ? '{"MessageId":"1"}' : '{"message":"Email address c@test.dev is not verified"}');
    });
});

const TOPIC = 'arn:aws:sns:ap-south-1:123456789012:quickdraw-email-events';
const CERT = 'https://sns.ap-south-1.amazonaws.com/SimpleNotificationService-0a1b2c.pem';
let server: Server, base: string, email: typeof import('./email.js'), privateKey: KeyObject, asked: string[], realFetch: typeof fetch;

/** A certificate that signs itself, because Node can only read them. */
function certificate(keys: { publicKey: KeyObject; privateKey: KeyObject }): string {
    const der = (tag: number, ...parts: Buffer[]) => {
        const body = Buffer.concat(parts), n = body.length;
        return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
    };
    const oid = (...bytes: number[]) => der(6, Buffer.from(bytes));
    const sha256Rsa = der(0x30, oid(0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 1, 1, 11), der(5));
    const name = der(0x30, der(0x31, der(0x30, oid(0x55, 4, 3), der(12, Buffer.from('sns.test')))));
    const valid = der(0x30, der(23, Buffer.from('260101000000Z')), der(23, Buffer.from('400101000000Z')));
    const content = der(0x30, der(2, Buffer.from([1])), sha256Rsa, name, valid, name, keys.publicKey.export({ type: 'spki', format: 'der' }));
    const signature = createSign('sha256').update(content).sign(keys.privateKey);
    const all = der(0x30, content, sha256Rsa, der(3, Buffer.from([0]), signature)).toString('base64');
    return `-----BEGIN CERTIFICATE-----\n${all.match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n`;
}

beforeAll(async () => {
    await new Promise<void>(done => ses.listen(0, '127.0.0.1', done));
    Object.assign(process.env, {
        AWS_ENDPOINT_URL_SESV2: `http://127.0.0.1:${(ses.address() as AddressInfo).port}`, AWS_ACCESS_KEY_ID: 'made-up', AWS_SECRET_ACCESS_KEY: 'made-up',
        EMAIL_PROVIDER: 'ses', AWS_REGION: 'ap-south-1', EMAIL_FROM: 'from@test.dev', SES_CONFIGURATION_SET: 'events', BREVO_API_KEY: ''
    });
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    privateKey = keys.privateKey;
    const pem = certificate(keys);
    // Nothing here may reach the real SNS
    realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (to: URL | string, init?: RequestInit) => {
        const url = String(to);
        if (url.startsWith('http://127.0.0.1')) return realFetch(to, init);
        asked.push(url);
        return url.endsWith('.pem') ? new Response(pem) : new Response('<ok/>');
    });
    email = await import('./email.ts');
    const { createEmailEventsRouter } = await import('./email-events.ts');
    const { default: express } = await import('express');
    const app = express();
    app.use(express.json(), createEmailEventsRouter());
    await new Promise<void>(done => { server = app.listen(0, '127.0.0.1', () => done()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); ses.close(); });

beforeEach(() => {
    [sent, asked, blocked, answer] = [[], [], [], { status: 200 }];
    process.env.EMAIL_EVENTS_TOPIC_ARN = `arn:aws:sns:ap-south-1:1:other, ${TOPIC}`;
    for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {});
    db.blockedEmail.createMany.mockImplementation(async ({ data }: any) => {
        for (const row of data) if (!blocked.some(b => b.hash === row.hash)) blocked.push({ createdAt: new Date(), ...row });
    });
    db.blockedEmail.findMany.mockImplementation(async ({ where }: any) => blocked.filter(b => where.hash.in.includes(b.hash)));
    db.blockedEmail.deleteMany.mockImplementation(async ({ where }: any) => {
        blocked = blocked.filter(b => where.hash ? !where.hash.in.includes(b.hash) : b.createdAt >= where.createdAt.lt);
    });
});

const mail = { to: 'c@test.dev', subject: 'Invitation:\n Backend', text: 'Bring {{ water }}' };

describe('sending with SES', () => {
    it('sends plain text in our name, signed for the region, and with the set that reports bounces', async () => {
        expect(email.isEmailReady()).toBe(true);
        await email.sendEmail(mail);
        expect(sent).toMatchObject([{
            FromEmailAddress: 'Hackerrank <from@test.dev>', Destination: { ToAddresses: ['c@test.dev'] }, ConfigurationSetName: 'events',
            Content: { Simple: { Subject: { Data: 'Invitation: Backend' }, Body: { Text: { Data: 'Bring {{ water }}', Charset: 'UTF-8' } } } },
            signedBy: expect.stringContaining('/ap-south-1/ses/aws4_request')
        }]);
    });

    it.each([
        ['an address that SES refuses', { status: 400, type: 'MessageRejected' }, { maybeSent: false, never: 'refused' }],
        ['too many at once', { status: 429, type: 'TooManyRequestsException' }, { maybeSent: false, never: undefined }],
        ['a mistake at SES', { status: 500, type: 'InternalFailure' }, { maybeSent: false, never: undefined }],
        ['no answer', { status: 0 }, { maybeSent: true, never: undefined }]
    ])('says what is known after %s, asks once, and names no address', async (_, how, known) => {
        answer = how;
        const error = await email.sendEmail(mail).catch(e => e);
        expect(error).toBeInstanceOf(email.EmailError);
        expect(error).toMatchObject(known);
        expect(error.message).not.toContain('c@test');
        expect(sent).toHaveLength(1);
    });

    it('is only ready with a region and a sender, and Brevo is not asked for a key', () => {
        for (const key of ['AWS_REGION', 'EMAIL_FROM']) {
            vi.stubEnv(key, '');
            expect(email.isEmailReady()).toBe(false);
            vi.unstubAllEnvs();
        }
        vi.stubEnv('EMAIL_PROVIDER', '');
        expect(email.isEmailReady()).toBe(false);
        vi.unstubAllEnvs();
    });

    it('takes back nothing at the Scheduler, and nothing at Brevo once its key is gone', async () => {
        vi.stubEnv('BREVO_API_KEY', 'made-up');
        expect(await email.cancelBatch('aws-1')).toBe(true);
        vi.unstubAllEnvs();
        expect(await email.cancelBatch('a-batch-of-brevo')).toBe(true);
        expect(asked).toEqual([]);
    });
});

const bounce = (type = 'Permanent', to = 'C@Test.dev') => ({ eventType: 'Bounce', bounce: { bounceType: type, bouncedRecipients: [{ emailAddress: to }] }, mail: { subject: 'secret' } });
const complaint = (kind?: string) => ({ notificationType: 'Complaint', complaint: { complainedRecipients: [{ emailAddress: 'Asha <c@test.dev>' }], complaintFeedbackType: kind } });

/** What SNS sends, signed with our made-up certificate. */
function sns(message: unknown, change: Record<string, unknown> = {}, version = '2') {
    const type = (change.Type as string) ?? 'Notification';
    const data: Record<string, unknown> = {
        Type: type, MessageId: randomBytes(4).toString('hex'), TopicArn: TOPIC, Timestamp: new Date().toISOString(),
        Message: typeof message === 'string' ? message : JSON.stringify(message), SignatureVersion: version, SigningCertURL: CERT, ...change
    };
    const names = type === 'Notification' ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'] : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
    const text = names.filter(n => data[n] !== undefined).map(n => `${n}\n${data[n]}\n`).join('');
    data.Signature = createSign(version === '1' ? 'RSA-SHA1' : 'RSA-SHA256').update(text).sign(privateKey, 'base64');
    return data;
}
const post = async (body: unknown, type = 'text/plain; charset=UTF-8') =>
    (await realFetch(base, { method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) })).status;

describe('what SES reports', () => {
    it.each(['1', '2'])('an address that does not exist gets no more email, with signature version %s', async version => {
        expect(await post(sns(bounce(), { Subject: 'Amazon SES' }, version))).toBe(200);
        expect(blocked).toMatchObject([{ reason: 'bounce', hash: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
        await expect(email.sendEmail({ ...mail, to: 'c@TEST.dev' })).rejects.toMatchObject({ never: 'blocked', maybeSent: false });
        expect(sent).toEqual([]);
        await email.sendEmail({ ...mail, to: 'other@test.dev' });
        // With the account of that person it is forgotten
        await email.forgetBlocks(['c@test.dev']);
        await email.sendEmail(mail);
        expect(sent).toHaveLength(2);
    });

    it('a complaint does the same, twice is one row, and old ones are forgotten', async () => {
        blocked = [{ hash: 'old', reason: 'bounce', createdAt: new Date(Date.now() - 366 * 86_400_000) }];
        expect(await post(sns(complaint('abuse')))).toBe(200);
        expect(await post(sns(complaint()))).toBe(200);
        expect(blocked).toMatchObject([{ reason: 'complaint' }]);
    });

    it.each([
        ['a full mailbox', bounce('Transient')], ['something unclear', bounce('Undetermined')], ['"this is not spam"', complaint('not-spam')],
        ['a delivery', { eventType: 'Delivery' }], ['the first sentence to a new topic', 'Successfully validated SNS topic'], ['something new', { bounce: 1 }]
    ])('nothing happens after %s', async (_, message) => {
        expect(await post(sns(message))).toBe(200);
        expect(blocked).toEqual([]);
    });

    it('believes nobody else', async () => {
        const good = sns(bounce());
        const before = asked.length;
        for (const bad of [
            sns(bounce(), { TopicArn: 'arn:aws:sns:ap-south-1:999999999999:mine' }),
            ...['http://sns.ap-south-1.amazonaws.com/SimpleNotificationService-1.pem', 'https://sns.ap-south-1.amazonaws.com.evil.test/SimpleNotificationService-1.pem',
                'https://evil.s3.amazonaws.com/SimpleNotificationService-1.pem', 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-1.pem',
                'https://sns.ap-south-1.amazonaws.com:444/SimpleNotificationService-1.pem', 'https://sns.ap-south-1.amazonaws.com@evil.test/SimpleNotificationService-1.pem',
                'https://sns.ap-south-1.amazonaws.com/?Action=x&a=/SimpleNotificationService-1.pem', 'nonsense'].map(SigningCertURL => ({ ...good, SigningCertURL }))
        ]) expect(await post(bad)).toBe(403);
        // Refused before anything was loaded
        expect(asked).toHaveLength(before);
        expect(await post({ ...good, Message: JSON.stringify(bounce('Permanent', 'victim@test.dev')) })).toBe(403);
        expect(await post({ ...good, SignatureVersion: '1' })).toBe(403);
        expect(await post({ ...good, Signature: '' })).toBe(403);
        expect(await post({ ...good, SignatureVersion: '3' })).toBe(400);
        expect(await post('{')).toBe(400);
        expect(blocked).toEqual([]);
        process.env.EMAIL_EVENTS_TOPIC_ARN = '';
        expect(await post(good)).toBe(404);
    });

    it('confirms the subscription of our own topic only', async () => {
        const SubscribeURL = `https://sns.ap-south-1.amazonaws.com/?Action=ConfirmSubscription&TopicArn=${TOPIC}&Token=t`;
        const ask = (change = {}) => sns('You have chosen to subscribe', { Type: 'SubscriptionConfirmation', Token: 't', SubscribeURL, ...change });
        const confirmed = () => asked.filter(url => !url.endsWith('.pem'));
        expect(await post(ask({ TopicArn: 'arn:aws:sns:ap-south-1:999999999999:mine' }))).toBe(403);
        expect(await post(ask({ SubscribeURL: 'https://evil.test/?Action=ConfirmSubscription' }))).toBe(403);
        expect(await post({ ...ask(), SubscribeURL: `${SubscribeURL}2` })).toBe(403);
        expect(confirmed()).toEqual([]);
        expect(await post(ask())).toBe(200);
        expect(confirmed()).toEqual([SubscribeURL]);
        expect(await post(ask({ Type: 'UnsubscribeConfirmation' }))).toBe(200);
        expect(confirmed()).toHaveLength(1);
    });

    it('lets SNS try again when the database is away', async () => {
        db.blockedEmail.createMany.mockRejectedValueOnce(new Error('away'));
        const message = sns(bounce());
        expect(await post(message)).toBe(500);
        expect(await post(message)).toBe(200);
        expect(blocked).toHaveLength(1);
    });
});
