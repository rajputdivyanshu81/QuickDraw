import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn(), create: vi.fn() },
    dsaProgress: { findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn(), update: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    dsaSubmission: { findMany: vi.fn(), findFirst: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    dsaDay: { findMany: vi.fn(), createMany: vi.fn() },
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
let made = 0;
let rooms: any[], rows: any[], answers: any[], days: any[];
const fits = (row: any, where: any) => Object.entries(where).every(([key, want]: any) => want?.in ? want.in.includes(row[key]) : row[key] === want);
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rows = []; answers = []; days = [];
    rooms = [...before];
    const rowOf = ({ where: { userId_problemId: k } }: any) => rows.find(r => r.userId === k.userId && r.problemId === k.problemId);
    db.$transaction.mockImplementation(async (work: any) => (typeof work === 'function' ? work(db) : Promise.all(work)));
    db.dsaProgress.findUnique.mockImplementation(async (q: any) => { const row = rowOf(q); return row ? { room: rooms.find(r => r.id === row.roomId) ?? null } : null; });
    db.dsaProgress.createMany.mockImplementation(async ({ data: [d] }: any) => { if (!rowOf({ where: { userId_problemId: d } })) rows.push({ triedAt: null, solvedAt: null, language: null, roomId: null, ...d }); });
    db.dsaProgress.update.mockImplementation(async (q: any) => Object.assign(rowOf(q), q.data));
    db.room.create.mockImplementation(async ({ data: { codeDocument, ...data } }: any) => {
        rooms.push({ id: 100 + rooms.length, interview: null, codeDocument: codeDocument?.create ?? null, ...data });
        return { id: rooms.at(-1).id };
    });
    db.dsaDay.findMany.mockImplementation(async ({ where }: any) => days.filter(d => fits(d, where)).sort((a, b) => b.day - a.day));
    db.dsaDay.createMany.mockImplementation(async ({ data }: any) => { if (!days.some(d => d.userId === data.userId && +d.day === +data.day)) days.push(data); });
    const newest = (where: any) => answers.filter(a => fits(a, where)).sort((a, b) => b.n - a.n);
    db.dsaSubmission.findMany.mockImplementation(async ({ where, skip = 0 }: any) => newest(where).slice(skip));
    db.dsaSubmission.findFirst.mockImplementation(async ({ where }: any) => newest(where)[0] ?? null);
    db.dsaSubmission.createMany.mockImplementation(async ({ data }: any) => {
        if (!answers.some(a => a.id === data.id && a.userId === data.userId)) answers.push({ ...data, createdAt: OLD, n: ++made });
    });
    db.dsaSubmission.deleteMany.mockImplementation(async ({ where }: any) => { answers = answers.filter(a => !fits(a, where)); });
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

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const today = () => new Date().toISOString().slice(0, 10);
const answer = (n: number, solved = true, user = 'me', room = '7') => call(user, 'PUT', '/two-sum', {
    room, result: { solved, language: 'python', day: today(), submission: { id: uuid(n), code: `answer ${n}`, passed: solved ? 7 : 2, total: 7 } }
});
const get = async (user: string, path: string) => {
    const res = await fetch(`${base}/dsa/submissions${path}`, { headers: { Authorization: user } });
    return { status: res.status, body: await res.json() as any };
};

it('keeps each answer once, also when it is sent again', async () => {
    await answer(1, false);
    await answer(2);
    await answer(2);
    const { submissions } = (await get('me', '/two-sum')).body;
    expect(submissions).toMatchObject([
        { id: uuid(2), language: 'python', passed: 7, total: 7, accepted: true, createdAt: OLD.toISOString() },
        { id: uuid(1), passed: 2, accepted: false }
    ]);
    expect((await get('me', `/two-sum/${uuid(1)}`)).body.submission).toMatchObject({ id: uuid(1), code: 'answer 1' });
    expect(db.dsaSubmission.findMany.mock.calls.every(([q]: any) => !q.select.code)).toBe(true);
    expect((await call('me', 'GET')).body.days).toEqual([today()]);
});

it('shows nobody the answers or days of someone else', async () => {
    await answer(1);
    expect((await get('friend', '/two-sum')).body).toEqual({ submissions: [] });
    expect((await get('friend', `/two-sum/${uuid(1)}`)).status).toBe(404);
    expect((await get('me', `/three-sum/${uuid(1)}`)).status).toBe(404);
    expect((await call('friend', 'GET')).body.days).toEqual([]);
    expect((await get('', '/two-sum')).status).toBe(403);
    // The same id from someone else is their own answer
    await answer(1, false, 'friend');
    expect((await get('me', '/two-sum')).body.submissions).toMatchObject([{ accepted: true }]);
});

it('keeps the newest 20 answers, and the last accepted one', async () => {
    await answer(1);
    await answer(2);
    for (let n = 3; n <= 25; n++) await answer(n, false);
    const { submissions } = (await get('me', '/two-sum')).body;
    expect(submissions).toHaveLength(21);
    expect(submissions.at(-1)).toMatchObject({ id: uuid(2), accepted: true });
    expect(submissions[0].id).toBe(uuid(25));
});

it('keeps the result when old answers cannot be deleted, and nothing when saving fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    db.dsaSubmission.findMany.mockRejectedValueOnce(new Error('down'));
    expect((await answer(1)).status).toBe(200);
    db.$transaction.mockRejectedValueOnce(new Error('down'));
    expect((await answer(2)).status).toBe(500);
});

it('saves no answer in an interview, and refuses what does not fit together', async () => {
    expect((await answer(1, true, 'me', '9')).status).toBe(409);
    const good = { id: uuid(1), code: 'x', passed: 7, total: 7 };
    for (const [solved, submission] of [
        [true, { ...good, passed: 6 }], [true, { ...good, passed: 0, total: 0 }], [false, { ...good, passed: 8 }], [false, { ...good, id: '1' }],
        [false, { ...good, code: '' }], [false, { ...good, code: 'x'.repeat(20_001) }]
    ] as const) {
        expect((await call('me', 'PUT', '/two-sum', { room: '7', result: { solved, language: 'java', submission } })).status).toBe(400);
    }
    expect((await get('me', '/made-up')).status).toBe(404);
    expect([answers, days, rows]).toEqual([[], [], []]);
});

it('takes the day where the person is, and none from a wrong clock', async () => {
    const at = (days: number) => new Date(Date.now() + days * 24 * 60 * 60_000).toISOString().slice(0, 10);
    const send = (day: string) => call('me', 'PUT', '/two-sum', { room: '7', result: { solved: false, language: 'java', day } });
    for (const day of [at(-3), at(3), '2020-01-01', at(0)]) expect((await send(day)).status).toBe(200);
    expect((await call('me', 'GET')).body.days).toEqual([at(0)]);
    expect((await send('yesterday')).status).toBe(400);
});
