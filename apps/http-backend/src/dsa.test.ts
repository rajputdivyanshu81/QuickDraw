import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn(), create: vi.fn() },
    dsaProgress: { findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn(), update: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn(), $queryRaw: vi.fn()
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
const before = [
    { id: 7, slug: 'mine', adminId: 'me', visibility: 'LINK', interview: null, codeDocument: { state: 'my code' } },
    { id: 8, slug: 'theirs', adminId: 'friend', visibility: 'LINK', interview: null, codeDocument: { state: 'their code' } },
    { id: 9, slug: 'interview', adminId: 'me', visibility: 'PRIVATE', interview: { id: 1 }, codeDocument: { state: 'secret' } }
];
let rooms: any[], rows: any[];
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rows = [];
    rooms = [...before];
    const rowOf = ({ where: { userId_problemId: k } }: any) => rows.find(r => r.userId === k.userId && r.problemId === k.problemId);
    db.$transaction.mockImplementation(async (work: any) => work(db));
    db.dsaProgress.findUnique.mockImplementation(async (q: any) => { const row = rowOf(q); return row ? { room: rooms.find(r => r.id === row.roomId) ?? null } : null; });
    db.dsaProgress.createMany.mockImplementation(async ({ data: [d] }: any) => { if (!rowOf({ where: { userId_problemId: d } })) rows.push({ triedAt: null, solvedAt: null, language: null, roomId: null, ...d }); });
    db.dsaProgress.update.mockImplementation(async (q: any) => Object.assign(rowOf(q), q.data));
    db.room.create.mockImplementation(async ({ data: { codeDocument, ...data } }: any) => {
        rooms.push({ id: 100 + rooms.length, interview: null, codeDocument: codeDocument?.create ?? null, ...data });
        return { id: rooms.at(-1).id };
    });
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

async function practise(user: string, problem = 'two-sum') {
    const res = await fetch(`${base}/dsa/practice/${problem}`, { method: 'POST', headers: { Authorization: user } });
    return { status: res.status, body: await res.json() as any };
}

it('the practice page has one private room for each person and problem', async () => {
    const { status, body } = await practise('me');
    expect(status).toBe(200);
    expect(rooms.at(-1)).toMatchObject({ id: body.roomId, adminId: 'me', visibility: 'PRIVATE', slug: expect.stringMatching(/^practice-/), codeDocument: null });
    expect((await practise('me')).body).toEqual(body);
    expect(db.room.create).toHaveBeenCalledTimes(1);
    const others = [(await practise('friend')).body.roomId, (await practise('me', 'three-sum')).body.roomId];
    expect(new Set([body.roomId, ...others]).size).toBe(3);
    // Opened is not tried
    expect((await call('me', 'GET')).body.progress[0]).toEqual({ problemId: 'two-sum', triedAt: null, solvedAt: null, language: null, roomId: body.roomId });
});

it.each([[7, 'my code'], [8, null], [9, null], [404, null]])('an older board %i keeps its place, and only code of my own comes along', async (roomId, code) => {
    rows.push({ userId: 'me', problemId: 'two-sum', triedAt: OLD, solvedAt: OLD, language: 'java', roomId });
    const { body } = await practise('me');
    expect(body.roomId).toBeGreaterThan(100);
    expect(rooms.at(-1).codeDocument).toEqual(code && { state: code });
    expect(rows).toEqual([{ userId: 'me', problemId: 'two-sum', triedAt: OLD, solvedAt: OLD, language: 'java', roomId: body.roomId }]);
});

it('a second window that opened at the same moment gets the same room', async () => {
    rows.push({ userId: 'me', problemId: 'two-sum', triedAt: null, solvedAt: null, language: null, roomId: null });
    // The first window finishes while this one waits for the row
    db.$queryRaw.mockImplementation(async () => { rooms.push({ ...before[0], id: 55, slug: 'practice-x', visibility: 'PRIVATE' }); rows[0].roomId = 55; });
    expect((await practise('me')).body).toEqual({ roomId: 55 });
    expect(db.room.create).not.toHaveBeenCalled();
});

it('practice needs a login and a problem that exists', async () => {
    expect((await practise('')).status).toBe(403);
    expect((await practise('me', 'made-up')).status).toBe(404);
    expect(rows).toEqual([]);
});

it('a failed Submit is tried, a good one is solved, and a later failure keeps it', async () => {
    expect((await submit(false)).body.progress).toMatchObject({ triedAt: expect.any(String), solvedAt: null, language: 'python' });
    const { solvedAt } = (await submit(true)).body.progress;
    expect(solvedAt).toEqual(expect.any(String));
    rows[0].solvedAt = OLD;
    for (const solved of [false, true]) {
        expect((await submit(solved, '7', 'me', 'java')).body.progress).toMatchObject({ solvedAt: OLD.toISOString(), language: 'java' });
    }
    expect((await call('me', 'GET')).body.progress).toMatchObject([{ problemId: 'two-sum', solvedAt: OLD.toISOString(), roomId: null }]);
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

it.each(['mine', 'theirs'])('Submit on another board does not move your code: %s', async (room) => {
    const { roomId } = (await practise('me')).body;
    expect((await submit(true, room)).body.progress).toMatchObject({ solvedAt: expect.any(String), roomId });
});

it.each(['9', 'interview', '404', 'nowhere', '0'])('saves nothing in an interview or a missing room: %s', async (room) => {
    expect(await submit(true, room)).toEqual({ status: 409, body: { message: 'Progress is not saved in this room' } });
    expect(rows).toEqual([]);
});

it('refuses unknown problems, wrong bodies and people without a login', async () => {
    expect((await call('me', 'PUT', '/made-up', { room: '7' })).status).toBe(404);
    for (const body of [{}, { room: '7' }, { room: 7 }, { room: '' }, { room: '7', result: {} }, { room: '7', result: { solved: 'yes', language: 'java' } }, { room: '7', result: { solved: true, language: 'text' } }]) {
        expect((await call('me', 'PUT', '/two-sum', body)).status).toBe(400);
    }
    expect((await call('', 'GET')).status).toBe(403);
    expect((await submit(true, '7', '')).status).toBe(403);
    expect(rows).toEqual([]);
});

it('says when it could not be saved', async () => {
    db.dsaProgress.upsert.mockRejectedValueOnce(new Error('down'));
    expect((await submit(true)).status).toBe(500);
});
