import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { ClientMessageSchema } from '@repo/common/types';
import { monitoringReady, stopMonitoring } from '@repo/monitoring';
import { freePort, pretendReceivers } from '../../../packages/monitoring/src/receivers';

/** Sends values that are easy to recognise in every kind of message, and looks for them in everything that is written down. */
const CANARY = 'ZQX7ZQX7ZQX7ZQX7';

vi.mock('@clerk/backend', () => ({
    verifyToken: async (token: string) => {
        if (token.startsWith('bad')) throw new Error(`Not a login: ${token.slice(0, 15)}`);
        return { sub: token.split('.')[0], email: 'ZQX7@example.com', name: 'ZQX7 Miller' };
    },
    createClerkClient: () => ({ users: { getUser: async () => ({}) } })
}));
vi.mock('@repo/db/user-sync', async original => ({
    ...await original<object>(),
    syncUser: async (_db: unknown, { id }: { id: string }) => { if (id === 'nodb') throw new Error('refused "ZQX7ZQX7ZQX7ZQX7"'); return 'ZQX7 Miller'; }
}));
vi.mock('@repo/db/access', async original => ({
    ...await original<object>(),
    getRoomAccess: async (_db: unknown, _user: string, key: string) => key.startsWith('mine') ? { status: 'ok', roomId: 7, role: 'OWNER', canEdit: true } : { status: 'denied' }
}));
vi.mock('@repo/db/client', () => {
    const run = (what: string) => async (args: unknown) => {
        const given = JSON.stringify(args, (_k, v) => v instanceof Uint8Array ? 'bytes' : v);
        throw Object.assign(new Error(`\nInvalid \`prisma.${what}()\` invocation:\n\n${given}\n\nValue "${given}" is not right`), { name: 'PrismaClientValidationError', meta: args });
    };
    const model = (name: string) => new Proxy({}, { get: (_t, method) => run(`${name}.${String(method)}`) });
    return { prismaClient: new Proxy({}, { get: (_t, name) => name === 'then' ? undefined : String(name).startsWith('$') ? run(String(name)) : model(String(name)) }) };
});

const written: string[] = [];
let receivers: Awaited<ReturnType<typeof pretendReceivers>>, server: typeof import('./index'), url = '', metrics = '';

beforeAll(async () => {
    receivers = await pretendReceivers();
    const port = await freePort();
    url = `ws://127.0.0.1:${port}`;
    metrics = `http://127.0.0.1:${await freePort()}/metrics`;
    for (const [name, value] of Object.entries({
        PORT: String(port), CLERK_SECRET_KEY: 'x', REDIS_URL: '', LOG_FORMAT: 'json', METRICS_PORT: new URL(metrics).port, SENTRY_DSN: receivers.dsn, OTEL_EXPORTER_OTLP_ENDPOINT: receivers.collector, OTEL_TRACES_SAMPLER_ARG: '1'
    })) vi.stubEnv(name, value);
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, method).mockImplementation((...args) => { written.push(args.join(' ')); });
    server = await import('./index');
    await monitoringReady();
}, 60_000);
afterAll(async () => {
    server.wss.close();
    vi.unstubAllEnvs();
    await receivers.close();
});

const open = (token: string) => new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(`${url}/${CANARY}?token=${token}`, { headers: { cookie: `__session=${CANARY}`, 'x-forwarded-for': '203.0.113.77' } });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
});

it('nothing private from any message is written down anywhere', async () => {
    await expect(open(`bad.${CANARY}`)).rejects.toThrow('401');
    await expect(open(`nodb.${CANARY}`)).rejects.toThrow('503');
    const ws = await open(`ann.${CANARY}`);

    const types = ClientMessageSchema.options.map(o => o.shape.type.value);
    expect(types.length).toBeGreaterThan(15);
    const shape = { id: 'ZQX7ZQX7ZQX7ZQX7', type: 'text', text: CANARY };
    const filled = {
        shape, message: JSON.stringify({ shape }), shapeId: CANARY, userId: CANARY, inCall: true, x: 1, y: 2, stage: 'CODE', minutes: 5, paused: true,
        stateVector: Buffer.from(CANARY).toString('base64'), update: Buffer.from(CANARY).toString('base64')
    };
    ws.send(JSON.stringify({ type: 'join_room', roomId: `mine ${CANARY}` }));
    // Twice: in a room, and in one with the name of a person that they are not in
    for (const roomId of [`mine ${CANARY}`, 'ZQX7 Miller']) for (const type of types) ws.send(JSON.stringify({ type, roomId, ...filled }));
    // What cannot be read
    for (const text of [`{"type":"group_message","message":${CANARY}"}`, CANARY, '', JSON.stringify({ type: CANARY }), JSON.stringify({ type: 'group_message', roomId: 'x', message: 5, [CANARY]: 1 }), JSON.stringify([CANARY])]) ws.send(text);

    const sent = types.length * 2 + 7;
    const count = (text: string) => [...text.matchAll(/^quickdraw_ws_messages_total\{.*\} (\d+)$/gm)].reduce((sum, m) => sum + Number(m[1]), 0);
    let numbers = '';
    await vi.waitFor(async () => {
        numbers = await (await fetch(metrics)).text();
        expect(count(numbers)).toBe(sent);
    }, 10_000);
    expect(numbers).toContain('quickdraw_ws_connections 1');
    ws.close();
    await stopMonitoring();

    // First that something did arrive
    for (const type of [...types, 'invalid']) {
        expect(numbers).toContain(`quickdraw_ws_messages_total{type="${type}"}`);
        expect(receivers.spans()).toContain(`ws ${type}`);
    }
    expect([...numbers.matchAll(/^quickdraw_ws_messages_total\{type="(.*)"\}/gm)].map(m => m[1]).filter(t => ![...types, 'invalid'].includes(t as never))).toEqual([]);
    expect(written.length).toBeGreaterThan(20);
    expect(receivers.reports().length).toBeGreaterThan(0);

    for (const [where, text] of Object.entries({ logs: written.join('\n'), metrics: numbers, outside: receivers.everything() })) {
        const at = text.search(/ZQX7|203\.0\.113/i);
        expect(at === -1 ? 'nothing' : `${where}: ${text.slice(Math.max(0, at - 300), at + 60)}`).toBe('nothing');
    }
});
