import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn() },
    dsaProgress: { findMany: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() }
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({}) }));

let server: Server, base: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });

const OLD = new Date('2026-12-01T10:00:00Z');
const rooms = [
    { id: 7, slug: 'mine', adminId: 'me', interview: null },
    { id: 8, slug: 'theirs', adminId: 'friend', interview: null },
    { id: 9, slug: 'interview', adminId: 'me', interview: { id: 1 } }
];
let rows: any[];
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rows = [];
    // A small database, so that the tests read what was really saved
    db.room.findUnique.mockImplementation(async ({ where }: any) => rooms.find(r => r.id === where.id || r.slug === where.slug) ?? null);
    db.dsaProgress.findMany.mockImplementation(async ({ where }: any) => rows.filter(r => r.userId === where.userId).map(({ userId: _, ...r }) => r));
    db.dsaProgress.upsert.mockImplementation(async ({ where: { userId_problemId: k }, create, update }: any) => {
        let row = rows.find(r => r.userId === k.userId && r.problemId === k.problemId);
        if (row) Object.assign(row, update);
        else rows.push(row = { triedAt: null, solvedAt: null, language: null, roomId: null, ...create });
        const { userId: _, ...seen } = row;
        return seen;
    });
    db.dsaProgress.updateMany.mockImplementation(async ({ where, data }: any) => {
        rows.filter(r => r.userId === where.userId && r.problemId === where.problemId && r.solvedAt === where.solvedAt).forEach(r => Object.assign(r, data));
    });
});

async function call(user: string, method: string, path = '', body?: unknown) {
    const res = await fetch(`${base}/dsa/progress${path}`, { method, headers: { Authorization: user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const submit = (solved: boolean, room = '7', user = 'me', language = 'python') => call(user, 'PUT', '/two-sum', { room, result: { solved, language } });

it('opening a problem remembers the board, and nothing else', async () => {
    expect(await call('me', 'PUT', '/two-sum', { room: '7' })).toEqual({
        status: 200, body: { progress: { problemId: 'two-sum', triedAt: null, solvedAt: null, language: null, roomId: 7 } }
    });
});

it('a failed Submit is tried, a good one is solved, and a later failure keeps it', async () => {
    expect((await submit(false)).body.progress).toMatchObject({ triedAt: expect.any(String), solvedAt: null, language: 'python' });
    const { solvedAt } = (await submit(true)).body.progress;
    expect(solvedAt).toEqual(expect.any(String));
    rows[0].solvedAt = OLD;
    for (const solved of [false, true]) {
        expect((await submit(solved, '7', 'me', 'java')).body.progress).toMatchObject({ solvedAt: OLD.toISOString(), language: 'java' });
    }
    expect((await call('me', 'GET')).body.progress).toMatchObject([{ problemId: 'two-sum', solvedAt: OLD.toISOString(), roomId: 7 }]);
});

it('solved at the first Submit', async () => {
    expect((await submit(true)).body.progress.solvedAt).toEqual(expect.any(String));
});

it('everyone has their own progress, also in one room', async () => {
    await submit(true);
    await submit(false, '7', 'friend');
    expect((await call('friend', 'GET')).body.progress).toMatchObject([{ solvedAt: null, roomId: null }]);
    expect((await call('me', 'GET')).body.progress).toMatchObject([{ solvedAt: expect.any(String) }]);
});

it("keeps your own board when you solve it in somebody else's room", async () => {
    await call('me', 'PUT', '/two-sum', { room: 'mine' });
    expect((await submit(true, 'theirs')).body.progress).toMatchObject({ solvedAt: expect.any(String), roomId: 7 });
});

it.each(['9', 'interview', '404', 'nowhere', '0'])('saves nothing in an interview or a missing room: %s', async (room) => {
    expect(await submit(true, room)).toEqual({ status: 409, body: { message: 'Progress is not saved in this room' } });
    expect(rows).toEqual([]);
});

it('refuses unknown problems, wrong bodies and people without a login', async () => {
    expect((await call('me', 'PUT', '/made-up', { room: '7' })).status).toBe(404);
    for (const body of [{}, { room: 7 }, { room: '' }, { room: '7', result: {} }, { room: '7', result: { solved: 'yes', language: 'java' } }, { room: '7', result: { solved: true, language: 'text' } }]) {
        expect((await call('me', 'PUT', '/two-sum', body)).status).toBe(400);
    }
    expect((await call('', 'GET')).status).toBe(403);
    expect((await call('', 'PUT', '/two-sum', { room: '7' })).status).toBe(403);
    expect(rows).toEqual([]);
});

it('keeps the result when the board is deleted at the same moment', async () => {
    db.dsaProgress.upsert.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'P2003' }));
    expect((await submit(true)).body.progress).toMatchObject({ solvedAt: expect.any(String), roomId: null });
    db.dsaProgress.upsert.mockRejectedValueOnce(new Error('down'));
    expect((await submit(true)).status).toBe(500);
});
