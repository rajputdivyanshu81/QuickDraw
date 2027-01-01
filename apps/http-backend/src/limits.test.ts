import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ user: { upsert: vi.fn() }, room: { findFirst: vi.fn() } }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
const verifyToken = vi.hoisted(() => vi.fn(async (token: string) => {
    if (!token) throw new Error('no token');
    return { sub: token };
}));
vi.mock('@clerk/backend', () => ({ verifyToken }));
/** The real limits, but a hundred times smaller. */
vi.mock('./shared.js', async load => {
    const real = await load<typeof import('./shared.js')>();
    return { ...real, limitOf: (name: string, options: Parameters<typeof real.limitOf>[1]) => real.limitOf(name, { ...options, limit: Math.ceil(options.limit as number / 100) }) };
});

let server: Server, base: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(() => { server.close(); });
beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

const ask = async (path: string, authorization?: string) => (await fetch(base + path, { headers: authorization ? { authorization } : {} })).status;
async function askOften(times: number, path: string, authorization: (n: number) => string | undefined) {
    const answers = [];
    for (let n = 0; n < times; n++) answers.push(await ask(path, authorization(n)));
    return answers;
}
// A route without a limit of its own
const ROUTE = '/rooms/1/sharing';

it('stops one login before it is checked, and nobody else', async () => {
    const answers = await askOften(12, ROUTE, () => 'Bearer busy');
    expect(answers.slice(0, 10)).not.toContain(429);
    expect(answers.slice(10)).toEqual([429, 429]);
    expect(verifyToken).toHaveBeenCalledTimes(10);
    expect(await ask(ROUTE, 'Bearer calm')).not.toBe(429);
});

it('counts a person who changes the login each time, and then asks the database no more', async () => {
    const answers = await askOften(12, ROUTE, n => `Bearer changing ${n}`);
    expect(answers.slice(0, 10)).not.toContain(429);
    expect(answers.slice(10)).toEqual([429, 429]);
    expect(verifyToken).toHaveBeenCalledTimes(12);
    expect(db.room.findFirst).toHaveBeenCalledTimes(10);
});

it('without a login nobody is counted, and nothing reaches the database', async () => {
    expect(new Set(await askOften(15, ROUTE, () => undefined))).toEqual(new Set([403]));
    expect(new Set(await askOften(15, '/health', () => undefined))).toEqual(new Set([200]));
    expect(db.user.upsert).not.toHaveBeenCalled();
});

it('finding a room by name has a limit, because it needs no login', async () => {
    db.room.findFirst.mockResolvedValue(null);
    expect(await askOften(8, '/room/x', () => undefined)).toEqual([...Array(6).fill(200), 429, 429]);
});

it('another website can read that it was too much', async () => {
    await askOften(10, ROUTE, () => 'Bearer site');
    const answer = await fetch(base + ROUTE, { headers: { authorization: 'Bearer site', origin: 'https://site.test' } });
    expect(answer.status).toBe(429);
    expect(answer.headers.get('access-control-allow-origin')).toBe('*');
    expect((await answer.json()).message).toContain('Too many requests');
});
