import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    roomMember: { count: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    interview: { findUnique: vi.fn() },
    roomCall: { findUnique: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn()
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
const removeFromCall = vi.hoisted(() => vi.fn());
vi.mock('./calls.js', async load => ({ ...await load<object>(), removeFromCall }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({}) }));

const KEY = 'k'.repeat(43);
const BOARD = 1, OLD = 2, COMPANY = 3, PRACTICE = 4, DSA = 5;
let rooms: any[], members: any[], logged: string;
let server: Server, base: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });

/** The parts of a Prisma `where` that these routes use. */
const matches = (row: any, where: any): boolean => Object.entries(where).every(([key, want]: [string, any]) =>
    key === 'room' ? matches(rooms.find(r => r.id === row.roomId), want) : want?.in ? want.in.includes(row[key]) : row[key] === want);
const updateMany = (rows: () => any[]) => async ({ where, data }: any) => {
    const hit = rows().filter(r => matches(r, where));
    hit.forEach(r => Object.assign(r, data));
    return { count: hit.length };
};
beforeEach(() => {
    vi.resetAllMocks();
    logged = '';
    for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation((...args) => { logged += args.map(String).join(' '); });
    rooms = [
        { id: BOARD, visibility: 'LINK', linkAccess: 'EDIT', shareKey: KEY }, { id: OLD, visibility: 'LINK', linkAccess: 'EDIT', shareKey: null },
        { id: COMPANY, visibility: 'PRIVATE', linkAccess: 'EDIT', shareKey: null }, { id: PRACTICE, visibility: 'LINK', linkAccess: 'NONE', shareKey: KEY },
        { id: DSA, visibility: 'PRIVATE', linkAccess: 'EDIT', shareKey: null }
    ].map(r => ({ ...r, adminId: 'owner', slug: `s${r.id}` }));
    members = [['owner', 'OWNER', PRACTICE], ['editor', 'EDITOR', BOARD], ['viewer', 'VIEWER', BOARD], ['cand', 'CANDIDATE', COMPANY], ['int', 'INTERVIEWER', COMPANY]]
        .map(([userId, role, roomId]) => ({ userId, role, roomId, user: { name: `Name ${userId}` } }));
    db.room.findFirst.mockImplementation(async ({ where }: any) => rooms.find(r => matches(r, where)) ?? null);
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        const room = rooms.find(r => matches(r, where));
        return room ? { ...room, members: members.filter(m => m.roomId === room.id && m.userId === select.members?.where.userId) } : null;
    });
    db.room.updateMany.mockImplementation(updateMany(() => rooms));
    db.roomMember.findMany.mockImplementation(async ({ where }: any) => members.filter(m => matches(m, where)));
    db.roomMember.count.mockImplementation(async ({ where }: any) => members.filter(m => matches(m, where)).length);
    db.roomMember.updateMany.mockImplementation(updateMany(() => members));
    db.roomMember.create.mockImplementation(async ({ data }: any) => {
        if (members.some(m => m.roomId === data.roomId && m.userId === data.userId)) throw { code: 'P2002' };
        members.push({ ...data, user: { name: null } });
    });
    db.roomMember.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = members.length;
        members = members.filter(m => !matches(m, where));
        return { count: before - members.length };
    });
    db.$transaction.mockImplementation(async (work: any) => typeof work === 'function' ? work(db) : Promise.all(work));
});

async function call(user: string, method: string, path: string, body?: unknown) {
    const res = await fetch(`${base}/rooms${path}`, { method, headers: { Authorization: user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const join = (user: string, room: number | string, key: unknown = KEY) => call(user, 'POST', `/${room}/join`, { key });
const roleOf = (userId: string, roomId: number = BOARD) => members.find(m => m.userId === userId && m.roomId === roomId)?.role;

it.each([['EDIT', 'EDITOR'], ['VIEW', 'VIEWER']])('the secret link with %s makes someone an %s', async (linkAccess, role) => {
    rooms[0].linkAccess = linkAccess;
    expect(await join('new', BOARD)).toEqual({ status: 200, body: { joined: true } });
    expect(roleOf('new')).toBe(role);
    expect((await join('new', BOARD)).body).toEqual({ joined: false });
});

it('opening the link again never changes the role of a member', async () => {
    for (const linkAccess of ['EDIT', 'VIEW', 'NONE']) {
        rooms[0].linkAccess = linkAccess;
        for (const who of ['owner', 'editor', 'viewer']) expect((await join(who, BOARD)).body).toEqual({ joined: false });
    }
    // Also not with a link that was replaced since
    expect((await join('viewer', BOARD, 'o'.repeat(43))).status).toBe(200);
    expect([roleOf('editor'), roleOf('viewer'), roleOf('owner')]).toEqual(['EDITOR', 'VIEWER', undefined]);
});

it('refuses a wrong key, a room without one, and a missing room, all in the same way', async () => {
    const wrong = await join('new', BOARD, 'o'.repeat(43));
    expect(wrong.status).toBe(410);
    for (const room of [COMPANY, DSA, 999]) expect(await join('new', room)).toEqual(wrong);
    for (const key of ['', 'short', KEY + 'k', 5, undefined, [KEY]]) expect((await call('new', 'POST', `/${BOARD}/join`, { key })).status).toBe(400);
    expect((await join('new', 'abc')).status).toBe(404);
    expect((await join('', BOARD)).status).toBe(403);
    expect(members).toHaveLength(5);
});

it('lets nobody new in when the owner says so', async () => {
    expect((await join('new', PRACTICE)).status).toBe(403);
    expect((await join('new', PRACTICE, 'o'.repeat(43))).status).toBe(410);
    expect(roleOf('new', PRACTICE)).toBeUndefined();
});

it('takes at most 500 people, so that the owner sees everyone', async () => {
    members.push(...Array.from({ length: 498 }, (_, i) => ({ userId: `p${i}`, role: 'EDITOR', roomId: BOARD, user: { name: null } })));
    const full = await join('late-comer', BOARD);
    expect([full.status, full.body.message]).toEqual([409, expect.stringContaining('500 people')]);
    expect((await join('p1', BOARD)).status).toBe(200);
    members.pop();
    expect((await join('late-comer', BOARD)).status).toBe(200);
});

it('an old board needs no key', async () => {
    expect((await join('new', OLD)).body).toEqual({ joined: false });
    expect(roleOf('new', OLD)).toBeUndefined();
});

it('two windows at once make one member, and a link replaced meanwhile makes none', async () => {
    const both = await Promise.all([join('twice', BOARD), join('twice', BOARD)]);
    expect(both.map(r => r.status)).toEqual([200, 200]);
    expect(members.filter(m => m.userId === 'twice')).toHaveLength(1);

    db.$transaction.mockImplementationOnce(async (work: any) => { rooms[0].shareKey = 'n'.repeat(43); return work(db); });
    expect((await join('late', BOARD)).status).toBe(410);
    expect(roleOf('late')).toBeUndefined();
});

it('limits tries per person, and never logs a key', async () => {
    db.room.findUnique.mockRejectedValueOnce(new Error('db down'));
    expect((await join('guesser', BOARD)).status).toBe(500);
    for (let i = 0; i < 19; i++) await join('guesser', BOARD, 'o'.repeat(43));
    expect((await join('guesser', BOARD)).status).toBe(429);
    expect((await join('someone', BOARD)).status).toBe(200);
    expect(logged).toContain('db down');
    expect(logged).not.toContain(KEY);
});

const actions = [
    ['GET', '/sharing'], ['PUT', '/sharing', { linkAccess: 'VIEW' }], ['PUT', '/sharing', { newLink: true }],
    ['PUT', '/people/viewer', { role: 'EDITOR' }], ['DELETE', '/people/viewer']
] as const;
it.each(['editor', 'viewer', 'guest', 'cand', 'int', ''])('"%s" manages no sharing', async who => {
    const before = JSON.stringify([rooms, members]);
    for (const room of [BOARD, OLD, COMPANY, PRACTICE, DSA]) for (const [method, path, body] of actions) {
        expect((await call(who, method, `/${room}${path}`, body)).status).toBe(who ? 404 : 403);
    }
    expect(JSON.stringify([rooms, members])).toBe(before);
});
it.each([COMPANY, DSA])('nor does the owner in private room %i', async room => {
    const before = JSON.stringify([rooms, members]);
    for (const [method, path, body] of actions) expect((await call('owner', method, `/${room}${path}`, body)).status).toBe(404);
    expect((await call('owner', 'DELETE', `/${room}/people/cand`)).status).toBe(404);
    expect(JSON.stringify([rooms, members])).toBe(before);
});

it('the owner sees the link and the people, and changes them', async () => {
    const people = [{ userId: 'editor', name: 'Name editor', role: 'EDITOR' }, { userId: 'viewer', name: 'Name viewer', role: 'VIEWER' }];
    expect((await call('owner', 'GET', `/${BOARD}/sharing`)).body).toEqual({ linkAccess: 'EDIT', key: KEY, people });
    expect((await call('owner', 'PUT', `/${BOARD}/sharing`, { linkAccess: 'VIEW' })).body).toEqual({ linkAccess: 'VIEW', key: KEY, people });
    const { body } = await call('owner', 'PUT', `/${BOARD}/sharing`, { newLink: true });
    expect(body).toEqual({ linkAccess: 'VIEW', key: expect.stringMatching(/^[\w-]{43}$/), people });
    expect(body.key).not.toBe(KEY);
    expect((await call('owner', 'PUT', `/${BOARD}/people/viewer`, { role: 'EDITOR' })).body.people[1].role).toBe('EDITOR');
    expect((await call('owner', 'PUT', `/${BOARD}/people/nobody`, { role: 'EDITOR' })).status).toBe(404);
});

it('removing someone makes a new link and ends their call', async () => {
    const { body } = await call('owner', 'DELETE', `/${BOARD}/people/viewer`);
    expect(body.people.map((p: any) => p.userId)).toEqual(['editor']);
    expect(body.key).not.toBe(KEY);
    expect(removeFromCall).toHaveBeenCalledWith(BOARD, 'viewer');
    expect((await join('viewer', BOARD)).status).toBe(410);
    expect((await join('viewer', BOARD, body.key)).body).toEqual({ joined: true });
});

it('any change gives an old board its secret link', async () => {
    expect((await call('owner', 'GET', `/${OLD}/sharing`)).body.key).toBeNull();
    const { body } = await call('owner', 'PUT', `/${OLD}/sharing`, { linkAccess: 'VIEW' });
    expect(body.key).toMatch(/^[\w-]{43}$/);
    expect((await join('new', OLD, body.key)).body).toEqual({ joined: true });
    expect(roleOf('new', OLD)).toBe('VIEWER');
});

it.each([{}, { linkAccess: 'OWNER' }, { newLink: false }, { key: KEY }])('refuses the change %j', async body => {
    expect((await call('owner', 'PUT', `/${BOARD}/sharing`, body)).status).toBe(400);
});
it.each(['OWNER', 'INTERVIEWER', 'CANDIDATE', undefined])('gives nobody the role %s', async role => {
    expect((await call('owner', 'PUT', `/${BOARD}/people/viewer`, { role })).status).toBe(400);
    expect(roleOf('viewer')).toBe('VIEWER');
});

it('leaves a shared board, and nothing else', async () => {
    expect((await call('viewer', 'DELETE', `/${BOARD}/membership`)).status).toBe(200);
    expect(roleOf('viewer')).toBeUndefined();
    expect((await call('viewer', 'DELETE', `/${BOARD}/membership`)).status).toBe(404);
    for (const [who, room] of [['cand', COMPANY], ['int', COMPANY], ['owner', PRACTICE]] as const) {
        expect((await call(who, 'DELETE', `/${room}/membership`)).status).toBe(404);
        expect(roleOf(who, room)).toBeDefined();
    }
});
