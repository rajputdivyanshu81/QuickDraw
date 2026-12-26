import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { monitoringReady, stopMonitoring } from '@repo/monitoring';
import { freePort, pretendReceivers } from '../../../packages/monitoring/src/receivers';
import { OTHER, routeFor, routesOf } from './monitoring.js';
import { REVIEW_CATEGORIES } from './review.js';

/**
 * Sends values that are easy to recognise to every route, as keys, tokens, names, emails and code. Then it looks for them
 * in the logs, the metrics, the traces and the error reports. A new route is part of this by itself.
 */
const CANARY = 'ZQX7ZQX7ZQX7ZQX7';

/** `room`: a room that is there even when the rest of the database fails. `reply`: what the AI says, in place of refusing the key. */
const db = vi.hoisted(() => ({ broken: true, room: null as object | null }));
const ai = { reply: null as string | null, asked: [] as string[] };
vi.mock('@clerk/backend', () => ({
    verifyToken: async (token: string) => {
        if (token.startsWith('bad')) throw Object.assign(new Error(`Not a login: ${token.slice(0, 15)}`), { reason: 'token-invalid' });
        return { ...(!token.startsWith('nosub') && { sub: token.split('.')[0] }), email: 'ZQX7@example.com', name: 'ZQX7 Miller' };
    },
    createClerkClient: () => ({ users: { getUser: async () => { throw new Error('no answer about "ZQX7"'); }, getUserList: async () => ({ data: [] }) } })
}));
vi.mock('@repo/db/user-sync', async original => ({ ...await original<object>(), syncUser: async () => 'ZQX7 Miller' }));
vi.mock('@repo/db/client', () => {
    /** Fails as Prisma does, and says everything it was given, or finds nothing. */
    const run = (what: string) => async (args: unknown) => {
        if (db.room && what === 'room.findUnique') return db.room;
        if (!db.broken) return /Many$|groupBy/.test(what) ? (what.endsWith('findMany') || what.endsWith('groupBy') ? [] : { count: 0 }) : what.endsWith('count') ? 0 : null;
        throw Object.assign(new Error(`\nInvalid \`prisma.${what}()\` invocation:\n\n${JSON.stringify(args, null, 2)}\n\nValue "${JSON.stringify(args)}" is not right`), { name: 'PrismaClientValidationError', meta: args });
    };
    const model = (name: string) => new Proxy({}, { get: (_t, method) => run(`${name}.${String(method)}`) });
    const prismaClient: object = new Proxy({}, {
        get: (_t, name) => name === 'then' ? undefined
            : name === '$transaction' ? async (work: unknown) => typeof work === 'function' ? work(prismaClient) : Promise.all(work as Promise<unknown>[])
            : name === '$disconnect' ? async () => {}
            : String(name).startsWith('$') ? run(String(name)) : model(String(name))
    });
    return { prismaClient, Prisma: { sql: String.raw, join: () => '', empty: '', JsonNull: null, DbNull: null, PrismaClientKnownRequestError: class extends Error {} } };
});

const written: string[] = [];
let receivers: Awaited<ReturnType<typeof pretendReceivers>>, server: Server, base = '', metrics = '', routes: ReturnType<typeof routesOf>;
const realFetch = globalThis.fetch;

beforeAll(async () => {
    receivers = await pretendReceivers();
    metrics = `http://127.0.0.1:${await freePort()}/metrics`;
    for (const [name, value] of Object.entries({
        CLERK_SECRET_KEY: 'x', LOG_FORMAT: 'json', METRICS_PORT: new URL(metrics).port, SENTRY_DSN: receivers.dsn, OTEL_EXPORTER_OTLP_ENDPOINT: receivers.collector,
        OTEL_TRACES_SAMPLER_ARG: '1', REDIS_URL: '', REMINDER_SECRET: CANARY, BREVO_API_KEY: CANARY, EMAIL_FROM: 'a@b.example', LIVEKIT_API_KEY: '', STREAM_API_KEY: '', R2_ENDPOINT: ''
    })) vi.stubEnv(name, value);
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, method).mockImplementation((...args) => { written.push(args.join(' ')); });
    // Every service outside repeats what it was sent, as some AI companies do with a wrong key
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
        const to = String(url instanceof Request ? url.url : url);
        if (to.startsWith('http://127.0.0.1')) return realFetch(url, init);
        if (String(init?.body).includes('WAIT')) return new Promise<Response>(() => {});
        ai.asked.push(String(init?.body));
        if (ai.reply !== null) return Response.json({ choices: [{ message: { content: ai.reply } }] });
        return new Response(JSON.stringify({ error: { message: `Incorrect API key: ${CANARY} ${String(init?.body)}` }, code: 'refused' }), { status: 401, headers: { 'content-type': 'application/json' } });
    });
    const { app } = await import('./index.ts');
    await monitoringReady();
    routes = routesOf(app);
    server = app.listen(0, '127.0.0.1');
    await new Promise(done => server.once('listening', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => {
    server.closeAllConnections();
    server.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await receivers.close();
});

const body = JSON.stringify({
    ai: { provider: 'openai', apiKey: `${CANARY}!$%`, model: 'm' }, messages: [{ role: 'user', content: CANARY }], board: CANARY, token: CANARY + CANARY + CANARY.slice(0, 11),
    key: 'ZQX7'.repeat(11).slice(1), name: 'ZQX7 name', title: CANARY, email: 'ZQX7@example.com', candidateEmail: 'ZQX7@example.com', document: `${CANARY}\u0000`, code: `class ${CANARY} {}`, source: CANARY,
    diagram: CANARY, language: 'java', slides: [{ elements: [{ type: 'text', text: CANARY, x: 'ZQX7' }] }], roomName: CANARY, notes: CANARY, text: CANARY, status: 'DONE', role: 'VIEWER', stdin: CANARY
});
let person = 0;
const call = (method: string, path: string, { token = `ann${person++}.${CANARY}`, sent = body as string | undefined } = {}) => realFetch(base + path, {
    method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', cookie: `__session=${CANARY}`, 'x-forwarded-for': '203.0.113.77', 'x-request-id': CANARY, traceparent: '00-5a5158375a5158375a5158375a515837-5a5158375a515837-01', 'x-reminder-secret': CANARY, 'user-agent': `Browser ${CANARY}` },
    ...(method !== 'GET' && { body: sent })
}).then(async res => { await res.arrayBuffer(); return res.status; });

it('knows the pattern of every route, also of a router inside a router', () => {
    const all = routes.map(r => `${r.method} ${r.pattern}`);
    expect(all.length).toBeGreaterThan(80);
    expect(all).toEqual(expect.arrayContaining(['GET /health', 'GET /chats/:roomId', 'POST /ai-chat', 'GET /interviews', 'POST /interviews/:roomId/review', 'PUT /teams/:teamId/candidates/:candidateId/status', 'GET /recordings/:id/link']));
    expect(routeFor(routes, 'GET', '/interviews/upcoming')).toBe('/interviews/upcoming');
    expect(routeFor(routes, 'GET', '/interviews/upcoming2')).toBe('/interviews/:roomId');
    expect(routeFor(routes, 'HEAD', '/teams/5/candidates/7/?token=x')).toBe('/teams/:teamId/candidates/:candidateId');
    for (const path of ['/', '/wp-login.php', `/rooms/1/${CANARY}`, '//health', '/health/x']) expect(routeFor(routes, 'GET', path)).toBe(OTHER);
});

it('nothing private from any route is written down anywhere', async () => {
    const seen = new Set<number>();
    for (const broken of [true, false]) {
        db.broken = broken;
        for (const { method, pattern } of routes) {
            const path = pattern.replace(/:\w+/g, broken ? '7' : CANARY);
            seen.add(await call(method, `${path}?token=${CANARY}`));
        }
    }
    // Requests that never get to a route, or that it cannot read
    expect(await call('POST', '/ai-chat', { sent: `{"ai":{"apiKey":${CANARY}"}}` })).toBe(400);
    expect(await call('POST', '/ai/check', { sent: `{"ai":{"apiKey":"${CANARY}` })).toBe(400);
    expect(await call('PUT', '/document/7', { sent: JSON.stringify({ document: CANARY.repeat(3_400_000) }) })).toBe(413);
    expect(await call('GET', `/room/${CANARY}%E0%A4%A`)).toBe(400);
    expect(await call('GET', `/invite/${CANARY}?token=${CANARY}`)).toBe(404);
    expect(await call('GET', '/rooms', { token: `bad.${CANARY}` })).toBe(403);
    expect(await call('GET', '/rooms', { token: `nosub.${CANARY}` })).toBe(403);
    expect(seen).toContain(500);

    // A review that gets as far as the AI, which refuses the key, writes nonsense, or writes a good one that we cannot save
    db.broken = true;
    db.room = { id: 7, adminId: 'somebody', visibility: 'PRIVATE', shareKey: null, members: [{ role: 'OWNER' }], track: 'LLD', problemId: null, document: `<p>${CANARY} notes</p>`, interview: null };
    const review = (provider = 'openai') => call('POST', '/interviews/7/review', { sent: JSON.stringify({ ai: { provider, apiKey: `${CANARY}key`, model: 'm' }, code: `class ${CANARY} {}`, diagram: `${CANARY} diagram` }) });
    const rating = { score: 3, citation: `class ${CANARY} {}`, comment: `${CANARY} is a clear name` };
    const scores = Object.fromEntries(REVIEW_CATEGORIES.map(name => [name, rating]));
    ai.asked = [];
    expect(await review()).toBe(400);
    expect(await review('anthropic')).toBe(400);
    expect(ai.asked).toHaveLength(2);
    for (const reply of [`I think that ${CANARY}`, JSON.stringify({ [CANARY]: CANARY }), JSON.stringify({ scores: { ...scores, solidPatterns: { ...rating, citation: `${CANARY} made up` } }, summary: CANARY })]) {
        ai.reply = reply;
        expect(await review()).toBe(502);
    }
    ai.reply = JSON.stringify({ scores, summary: `${CANARY} did well` });
    expect(await review()).toBe(500);
    expect(ai.asked.every(sent => sent.includes(`class ${CANARY} {}`) && sent.includes(`${CANARY} notes`))).toBe(true);
    for (const line of ['AI request failed: AI_KEY_REJECTED', 'AI review failed: AI review was invalid', 'Review route error: PrismaClientValidationError']) expect(written.join('\n')).toContain(line);
    db.room = ai.reply = null;

    // Someone who leaves before the answer
    await expect(realFetch(`${base}/ai-chat`, {
        method: 'POST', headers: { authorization: `Bearer gone.${CANARY}`, 'content-type': 'application/json' }, body: body.replace(`"content":"${CANARY}"`, '"content":"WAIT"'), signal: AbortSignal.timeout(500)
    })).rejects.toThrow();

    await vi.waitFor(async () => expect(await (await realFetch(metrics)).text()).toContain('route="/ai-chat",status="499"'), 5_000);
    const numbers = await (await realFetch(metrics)).text();
    await stopMonitoring();

    // First that something did arrive, or the rest would prove nothing
    expect(written.length).toBeGreaterThan(50);
    expect(written.every(line => JSON.parse(line).message)).toBe(true);
    expect(receivers.reports().length).toBeGreaterThan(5);
    for (const { pattern } of routes) {
        expect(numbers).toContain(`route="${pattern}"`);
        expect(receivers.spans()).toContain(pattern);
    }
    expect(numbers).toContain('route="other",status="404"');

    for (const [where, text] of Object.entries({ logs: written.join('\n'), metrics: numbers, outside: receivers.everything() })) {
        const at = text.search(/ZQX7|203\.0\.113|5a5158375a515837/i);
        expect(at === -1 ? 'nothing' : `${where}: ${text.slice(Math.max(0, at - 300), at + 60)}`).toBe('nothing');
    }
}, 90_000);
