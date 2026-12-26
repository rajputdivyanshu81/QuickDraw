import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from './index.ts';

const API = 'https://lambda.ap-south-1.amazonaws.com/2025-09-09/microvms';
const PROGRAM = JSON.stringify({ compiler: 'gcc-13.2.0', code: 'PRIVATE-code' });
const ANSWER = '{"status":"0","compiler_error":"","program_output":"3\\n","program_error":""}';

/** What AWS would do: a reply for each kind of request, in turn. The last one stays. */
let replies: Record<string, (() => Response | Promise<Response>)[]>;
let calls: { what: string; body: any; headers: Headers; url: string }[];
let logged: string;
const json = (body: unknown, status = 200) => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const MACHINE = { microvmId: 'mvm-1', endpoint: 'abc.lambda-microvm.ap-south-1.on.aws' };

beforeEach(() => {
    vi.stubEnv('AWS_REGION', 'ap-south-1');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKID');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'aws-secret');
    vi.stubEnv('AWS_SESSION_TOKEN', 'session');
    vi.stubEnv('CODE_RUNNER_SECRET', 'right');
    vi.stubEnv('RUNNER_IMAGE_ARN', 'arn:image');
    vi.stubEnv('CLOSED_CONNECTOR_ARN', 'arn:closed');
    calls = [];
    logged = '';
    replies = {
        start: [json({ ...MACHINE, state: 'PENDING' })],
        look: [json({ ...MACHINE, state: 'PENDING' }), json({ ...MACHINE, state: 'RUNNING' })],
        token: [json({ authToken: { 'X-aws-proxy-auth': 'jwe' } })],
        program: [json(ANSWER)],
        end: [json('')]
    };
    vi.spyOn(console, 'error').mockImplementation((...all) => { logged += all.join(' '); });
    vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
        const request = new Request(input, init);
        const { url, method } = request;
        const what = url === `https://${MACHINE.endpoint}/run` ? 'program' : url === API ? 'start' : url === `${API}/mvm-1/auth-token` ? 'token'
            : url === `${API}/mvm-1` ? { GET: 'look', DELETE: 'end' }[method] ?? method : url;
        const text = await request.text();
        calls.push({ what, body: text && JSON.parse(text), headers: request.headers, url });
        const next = replies[what]!;
        const reply = next.length > 1 ? next.shift()! : next[0]!;
        return Promise.race([reply(), new Promise<never>((_, reject) => request.signal.addEventListener('abort', () => reject(request.signal.reason)))]);
    });
});
const ask = (extra: object = {}) => handler({ headers: { authorization: 'Bearer right' }, body: PROGRAM, requestContext: { http: { method: 'POST' } }, ...extra });
const done = () => calls.map(({ what }) => what);

describe('a program', () => {
    it('gets a machine of its own, which is thrown away', async () => {
        expect(await ask()).toMatchObject({ statusCode: 200, body: ANSWER });
        expect(done()).toEqual(['start', 'look', 'look', 'token', 'program', 'end']);
        await ask();
        expect(done().filter((what) => what === 'start')).toHaveLength(2);
    });

    it('gets one without a role, the network or a log', async () => {
        await ask();
        expect(calls[0]!.body).toEqual({
            clientToken: expect.any(String),
            imageIdentifier: 'arn:image',
            egressNetworkConnectors: ['arn:closed'],
            ingressNetworkConnectors: ['arn:aws:lambda:ap-south-1:aws:network-connector:aws-network-connector:HTTP_INGRESS'],
            maximumDurationInSeconds: 60,
            logging: { disabled: {} }
        });
        expect(calls[0]!.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/ap-south-1\/lambda\/aws4_request, /);
        expect(calls[3]!.body).toEqual({ expirationInMinutes: 1, allowedPorts: [{ port: 8080 }] });
    });

    it('does not take our secrets with it', async () => {
        await ask({ headers: { authorization: 'Bearer right', cookie: 'mine' } });
        const { body, headers } = calls.find(({ what }) => what === 'program')!;
        expect(body).toEqual(JSON.parse(PROGRAM));
        expect([...headers.keys()].sort()).toEqual(['content-type', 'x-aws-proxy-auth', 'x-aws-proxy-port']);
        // And AWS does not learn the code
        expect(JSON.stringify(calls.filter(({ what }) => what !== 'program'))).not.toMatch(/PRIVATE|Bearer right/);
    });

    it('can come in base64, as Lambda sometimes sends it', async () => {
        await ask({ body: Buffer.from(PROGRAM).toString('base64'), isBase64Encoded: true });
        expect(calls.find(({ what }) => what === 'program')!.body).toEqual(JSON.parse(PROGRAM));
    });
});

it.each([
    ['another secret', { headers: { authorization: 'Bearer wrong' } }, 401],
    ['no secret', { headers: {} }, 401],
    ['no program', { body: '' }, 400],
    ['another method', { requestContext: { http: { method: 'GET' } } }, 400]
])('starts nothing for %s', async (_name, extra, statusCode) => {
    expect((await ask(extra)).statusCode).toBe(statusCode);
    expect(calls).toEqual([]);
});

it.each(['CODE_RUNNER_SECRET', 'RUNNER_IMAGE_ARN', 'CLOSED_CONNECTOR_ARN'])('starts nothing without %s', async (name) => {
    vi.stubEnv(name, ' ');
    expect((await ask()).statusCode).toBe(502);
    expect(calls).toEqual([]);
    expect(logged).toContain(`${name} is not set`);
});

describe('when AWS', () => {
    it('is too busy, it asks again for the same machine', async () => {
        replies.start = [json({}, 429), json({}, 500), json({ ...MACHINE, state: 'RUNNING' })];
        expect((await ask()).statusCode).toBe(200);
        expect(done()).toEqual(['start', 'start', 'start', 'token', 'program', 'end']);
        expect(new Set(calls.slice(0, 3).map(({ body }) => body.clientToken)).size).toBe(1);
    });

    it('stays busy, it gives up after 8 seconds', async () => {
        // In real time, because AbortSignal.timeout does not follow a pretended clock
        replies.start = [json({}, 429)];
        const begin = Date.now();
        expect((await ask()).statusCode).toBe(502);
        expect(Date.now() - begin).toBeGreaterThan(7_900);
        expect(new Set(done())).toEqual(new Set(['start']));
    }, 12_000);

    it.each<[string, () => void, string]>([
        ['refuses', () => { replies.start = [json({ message: 'AccessDenied' }, 403)]; }, 'start'],
        ['starts a machine that ends at once', () => { replies.look = [json({ ...MACHINE, state: 'TERMINATED' })]; }, 'end'],
        ['gives no token', () => { replies.token = [json({}, 404)]; }, 'end'],
        ['cannot reach the machine', () => { replies.program = [json('PRIVATE', 502)]; }, 'end'],
        ['loses the machine', () => { replies.program = [() => { throw new TypeError('PRIVATE'); }]; }, 'end']
    ])('%s, no machine stays and nothing is told', async (_name, fail, last) => {
        fail();
        expect(await ask()).toMatchObject({ statusCode: 502, body: '{"message":"The program could not be run"}' });
        expect(done().at(-1)).toBe(last);
        expect(logged).toContain('Could not run a program');
    });

    it('cannot end the machine, the person still gets the answer', async () => {
        replies.end = [json({}, 500)];
        expect((await ask()).statusCode).toBe(200);
        expect(logged).toContain('Could not end a machine early');
    });
});
