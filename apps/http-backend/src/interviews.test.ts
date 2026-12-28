import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiReviewSchema } from '@repo/common/interview';

const db = vi.hoisted(() => {
    const names = ['user', 'room', 'interview', 'interviewReview', 'interviewNote', 'roomInvite', 'roomMember', 'interviewQuestion', 'codeDocument', 'candidate', 'teamMember'];
    const methods = ['findUnique', 'findFirst', 'findMany', 'create', 'update', 'updateMany', 'upsert', 'deleteMany', 'count'];
    const models: any = Object.fromEntries(
        names.map(n => [n, Object.fromEntries(methods.map(m => [m, vi.fn()]))])
    );
    return { ...models, $transaction: vi.fn(), $queryRaw: vi.fn() };
});
const { deleteRoom, updateRoomMetadata } = vi.hoisted(() => ({ deleteRoom: vi.fn(), updateRoomMetadata: vi.fn() }));
const getUser = vi.hoisted(() => vi.fn());
const interviewMinutes = vi.hoisted(() => vi.fn());
vi.mock('./voice-minutes.js', async load => ({ ...await load<object>(), interviewMinutes }));
vi.mock('livekit-server-sdk', async load => ({
    ...(await load<typeof import('livekit-server-sdk')>()),
    RoomServiceClient: class { deleteRoom = deleteRoom; updateRoomMetadata = updateRoomMetadata; }
}));
// So that the keys of whoever runs this are never used
vi.mock('@stream-io/node-sdk', () => ({ StreamClient: class { constructor() { throw new Error('not in this test'); } } }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t, name: t }; },
    createClerkClient: () => ({ users: { getUser } })
}));

const COMPANY = 2, SOLO = 1, OTHER = 3;
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const token = (c: string) => c.repeat(43);
const scores = {
    requirements: 1, classDesign: 2, relationships: 3, solidPatterns: 4, codeQuality: 1, extensibility: 2, communication: 3
};
const rating = { score: 3, citation: 'class Ticket', comment: 'Clear duty.' };
const aiScores = {
    requirements: rating, classDesign: rating, relationships: rating, solidPatterns: rating,
    codeQuality: null, extensibility: rating
};

const own = {
    title: 'Coffee machine', difficulty: 'Easy', description: 'Design one', requirements: ['Makes coffee'], constraints: [],
    followUps: [{ prompt: 'Add tea', lookFor: 'PRIVATE-look' }], notes: 'PRIVATE-own'
};

// Rows are complete and `select` is ignored, so a route that passes a row straight
// through leaks a PRIVATE marker and fails.
const user = (id: string) => ({ id, name: `Name ${id}`, email: 'PRIVATE-email', password: 'PRIVATE-password' });
let rooms: any[], members: any[], interviews: any[], reviews: any[], invites: any[], notes: any[], questions: any[];

/** The parts of a Prisma `where` that these routes use. */
function matches(row: any, where: any = {}): boolean {
    return Object.entries(where).every(([key, want]: [string, any]) => {
        if (key === 'OR') return want.some((w: any) => matches(row, w));
        // `team: { members: { some } }`: these rows have no team
        if (key === 'team') return !!row.team;
        if (!(want instanceof Object)) return row[key] === want;
        const has = row[key];
        return Object.entries(want).every(([op, value]: [string, any]) => {
            if (op === 'not') return has !== value;
            if (has === null) return false; // as in SQL
            if (op === 'in') return value.includes(has);
            if (op === 'notIn') return !value.includes(has);
            return { gt: has > value, gte: has >= value, lt: has < value }[op] ?? expect.fail(`unknown operator ${op}`);
        });
    });
}
const updateMany = (table: () => any[]) => async ({ where, data }: any) => {
    const hit = table().filter(r => matches(r, where));
    hit.forEach(r => Object.entries(data).forEach(([k, v]: [string, any]) => {
        r[k] = v?.increment ? r[k] + v.increment : v;
    }));
    return { count: hit.length };
};
const fullRoom = (r: any, userId?: string) =>
    r && { ...r, members: members.filter(m => m.roomId === r.id && (!userId || m.userId === userId)), invites, interview: interviews.find(i => i.roomId === r.id) ?? null };
const fullInterview = (i: any, userId?: string) =>
    i && { ...i, room: fullRoom(rooms.find(r => r.id === i.roomId), userId), notes, reviews };

let server: Server, toggleServer: Server, base: string, toggleBase: string;
const onAiDisabled = vi.fn(), onAiChanged = vi.fn();
beforeAll(async () => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'x', LIVEKIT_URL: 'wss://livekit.invalid', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '', STREAM_API_KEY: '', STREAM_API_SECRET: '', BREVO_API_KEY: '', EMAIL_FROM: '' });
    const { app } = await import('./index.ts');
    const { createInterviewsRouter } = await import('./interviews.ts');
    const toggleApp = express().use(express.json()).use('/interviews', createInterviewsRouter({ onAiDisabled, onAiChanged }));
    server = app.listen(0);
    toggleServer = toggleApp.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
    toggleBase = `http://localhost:${(toggleServer.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); toggleServer.close(); });

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    rooms = [
        { id: SOLO, visibility: 'LINK' }, { id: COMPANY, visibility: 'PRIVATE' }, { id: OTHER, visibility: 'PRIVATE' }
    ].map(r => ({ ...r, slug: `s${r.id}`, adminId: 'owner', track: 'LLD', problemId: 'parking-lot', document: 'PRIVATE-doc', shareKey: null as string | null }));
    members = [['owner', 'OWNER'], ['int', 'INTERVIEWER'], ['cand', 'CANDIDATE']]
        .map(([userId, role]) => ({ roomId: COMPANY, userId, role, user: user(userId!) }));
    interviews = rooms.map(r => ({
        id: r.id * 10, roomId: r.id, stage: 'CLARIFY', stageEndsAt: null, startedAt: null, endedAt: null,
        aiEnabled: false, aiPaused: false, revealedHints: 0, createdAt: new Date(0), pausedSeconds: null, setup: null, cluesUsed: null,
        title: null, startsAt: null, candidateEmail: r.id === COMPANY ? 'PRIVATE-candidate' : null, candidateNotes: null, cancelledAt: null, candidateAddedAt: null,
        invitedAt: null, timeZone: 'PRIVATE-zone', reminderBatch: null, oldReminders: ['PRIVATE-batch']
    }));
    getUser.mockResolvedValue({ emailAddresses: [] });
    onAiChanged.mockResolvedValue(undefined);
    const review = (id: number, interviewId: number, author: string, authorId: string | null, shared: boolean, s: any, summary: string) =>
        ({ id, interviewId, author, authorId, shared, scores: s, summary, createdAt: new Date(0), user: authorId && user(authorId) });
    reviews = [
        review(1, 20, 'HUMAN', 'int', false, scores, 'PRIVATE-review'),
        review(2, 20, 'AI', null, true, { ...aiScores, communication: rating, secret: 'PRIVATE-json' }, 'shared feedback'),
        review(3, 10, 'AI', null, false, aiScores, 'solo feedback'),
        review(4, 30, 'HUMAN', 'owner', false, scores, 'PRIVATE-other')
    ];
    notes = [{ id: 1, interviewId: 20, authorId: 'int', body: 'PRIVATE-note', updatedAt: new Date(0), author: user('int') }];
    const invite = (id: string, c: string, role: string, extra = {}) => ({
        id, roomId: COMPANY, role, tokenHash: sha(token(c)), expiresAt: new Date(Date.now() + 60_000), usedAt: null,
        createdAt: new Date(0), createdById: 'owner', ...extra
    });
    invites = [
        invite('good', 'a', 'CANDIDATE'), invite('interviewer', 'b', 'INTERVIEWER'),
        invite('expired', 'c', 'CANDIDATE', { expiresAt: new Date(0) }),
        invite('used', 'd', 'CANDIDATE', { usedAt: new Date(0) }),
        invite('elsewhere', 'e', 'CANDIDATE', { roomId: OTHER })
    ];

    questions = [{ id: 1, ownerId: 'owner', teamId: null, content: own, updatedAt: new Date(0) }, { id: 2, ownerId: 'owner', teamId: null, content: { title: 'Half' }, updatedAt: new Date(0) }];
    db.interviewQuestion.findFirst.mockImplementation(async ({ where }: any) => questions.find(q => matches(q, where)) ?? null);
    db.interviewQuestion.findMany.mockImplementation(async ({ where }: any) => questions.filter(q => matches(q, where)));
    db.interviewQuestion.count.mockImplementation(async ({ where }: any) => questions.filter(q => matches(q, where)).length);
    db.interviewQuestion.create.mockImplementation(async ({ data }: any) => {
        const row = { id: 9, teamId: null, updatedAt: new Date(0), ...data }; questions.push(row); return row;
    });
    db.interviewQuestion.updateMany.mockImplementation(updateMany(() => questions));
    db.interviewQuestion.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = questions.length;
        questions = questions.filter(q => !matches(q, where));
        return { count: before - questions.length };
    });
    db.codeDocument.findUnique.mockResolvedValue({ state: Buffer.from('code') });
    db.roomMember.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = members.length;
        members = members.filter(m => !matches(m, where));
        return { count: before - members.length };
    });

    db.room.findUnique.mockImplementation(async ({ where, select }: any) =>
        fullRoom(rooms.find(r => matches(r, where)), select.members?.where.userId));
    db.room.create.mockImplementation(async ({ data }: any) => ({
        id: 99, interview: {
            ...interviews[0], ...data.interview.create, roomId: 99,
            room: { track: data.track ?? null, problemId: data.problemId ?? null, visibility: data.visibility, slug: data.slug }
        }
    }));
    db.interview.findUnique.mockImplementation(async ({ where }: any) => fullInterview(interviews.find(i => matches(i, where))));
    db.interview.findMany.mockImplementation(async ({ where, take, select }: any) => {
        const { room, ...own } = where;
        const uid = room.OR?.[0].adminId;
        const membersOf = uid ? undefined : select.room.select.members.where.userId;
        const planned = (i: any) => i.startsAt?.getTime() ?? Infinity;
        return interviews.filter(i => matches(i, own))
            .map(i => ({ ...fullInterview(i, membersOf), reviews: reviews.filter(r => r.interviewId === i.id && matches(r, select.reviews?.where)) }))
            .filter(i => !uid || i.room.adminId === uid || i.room.members.some((m: any) => m.userId === uid))
            .filter(i => !room.visibility || i.room.visibility === room.visibility)
            .sort((a, b) => (where.OR ? planned(a) - planned(b) || 0 : 0) || b.id - a.id).slice(0, take);
    });
    db.room.update.mockImplementation(async ({ where, data }: any) => { Object.assign(rooms.find(r => r.id === where.id), data); });
    db.interview.updateMany.mockImplementation(updateMany(() => interviews));
    db.interview.update.mockImplementation(async (a: any) => { await updateMany(() => interviews)(a); return {}; });
    db.interviewReview.findMany.mockImplementation(async ({ where }: any) => reviews.filter(r => matches(r, where)));
    db.interviewReview.findFirst.mockImplementation(async ({ where }: any) => reviews.find(r => matches(r, where)) ?? null);
    db.interviewReview.create.mockImplementation(async ({ data }: any) => {
        const row = { id: 50, ...data }; reviews.push(row); return row;
    });
    db.interviewReview.update.mockImplementation(async ({ where, data }: any) =>
        Object.assign(reviews.find(r => r.id === where.id), data));
    db.interviewReview.updateMany.mockImplementation(updateMany(() => reviews));
    db.interviewNote.findMany.mockImplementation(async ({ where }: any) => notes.filter(n => matches(n, where)));
    db.interviewNote.upsert.mockImplementation(async ({ create }: any) => ({ ...create, updatedAt: new Date(0) }));
    db.roomMember.findMany.mockImplementation(async ({ where }: any) => members.filter(m => matches(m, where)));
    db.roomMember.create.mockImplementation(async ({ data }: any) => {
        if (members.some(m => m.roomId === data.roomId && m.userId === data.userId)) throw { code: 'P2002' };
        members.push({ ...data, user: user(data.userId) });
    });
    db.roomInvite.findUnique.mockImplementation(async ({ where }: any) => {
        const row = invites.find(i => matches(i, where));
        return row ? { ...row } : null;
    });
    db.roomInvite.findMany.mockImplementation(async ({ where }: any) => invites.filter(i => matches(i, where)));
    db.roomInvite.create.mockImplementation(async ({ data }: any) => {
        const row = { id: 'new', usedAt: null, createdAt: new Date(), ...data }; invites.push(row); return row;
    });
    db.roomInvite.updateMany.mockImplementation(updateMany(() => invites));
    db.roomInvite.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = invites.length;
        invites = invites.filter(i => !matches(i, where));
        return { count: before - invites.length };
    });
    // Puts invites back if the callback throws, as a rolled back transaction would.
    db.$transaction.mockImplementation(async (fn: any) => {
        const used = invites.map(i => [i, i.usedAt]);
        try { return await fn(db); } catch (e) {
            if ((e as any)?.code) used.forEach(([i, at]: any) => { i.usedAt = at; });
            throw e;
        }
    });
});

async function call(who: string, method: string, path: string, body?: unknown, root = base, at = 'interviews') {
    const res = await fetch(`${root}/${at}${path}`, {
        method,
        headers: { Authorization: who && `Bearer ${who}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) };
}
const accept = (who: string, t: string) => call(who, 'POST', '/invites/accept', { token: t });
const card = { scores, summary: 'ok' };

const plan = { title: 'Backend round', startsAt: null, candidateEmail: 'c@test.dev', candidateNotes: 'Bring water', roundMinutes: 45 };

//  method, path, body, then status for: company owner, interviewer, candidate, outsider | solo owner, guest
const routes: [string, string, unknown, number, number, number, number, number, number][] = [
    ['GET', '', undefined, 200, 200, 200, 403, 200, 200],
    ['GET', '/report', undefined, 200, 200, 403, 403, 200, 403],
    ['POST', '/invites', { role: 'CANDIDATE' }, 201, 201, 403, 403, 409, 403],
    ['POST', '/invitation', { timeZone: 'UTC' }, 501, 501, 403, 403, 409, 403],
    ['GET', '/guide', undefined, 200, 200, 403, 403, 409, 403],
    ['GET', '/invites', undefined, 200, 200, 403, 403, 409, 403],
    ['DELETE', '/invites/good', undefined, 200, 200, 403, 403, 409, 403],
    ['GET', '/notes', undefined, 200, 200, 403, 403, 409, 403],
    ['PUT', '/notes', { body: 'n' }, 200, 200, 403, 403, 409, 403],
    ['PUT', '/scorecard', card, 200, 200, 403, 403, 200, 403],
    ['DELETE', '/members/cand', undefined, 200, 200, 403, 403, 409, 403],
    ['POST', '/again', undefined, 201, 201, 403, 403, 201, 403],
    ['POST', '/clues', { stage: 'CLARIFY', current: 0 }, 409, 409, 403, 403, 200, 403],
    ['PUT', '/reviews/1/share', { shared: true }, 200, 200, 403, 403, 409, 403],
    ['POST', '/hints', { current: 0 }, 200, 200, 403, 403, 200, 403],
    ['PUT', '/ai', { enabled: true }, 200, 200, 403, 403, 200, 403],
    ['PUT', '/schedule', plan, 200, 200, 403, 403, 409, 403],
    ['PUT', '/question', { track: 'LLD', problemId: 'elevator' }, 200, 200, 403, 403, 409, 403],
    ['PUT', '/shown-problem', { shown: null }, 409, 409, 403, 403, 409, 403], // these rooms have a chosen question
    ['PUT', '/cancelled', { cancelled: true }, 200, 200, 403, 403, 409, 403]
];
const writes = () => [
    db.interview.update, db.interview.updateMany, db.interviewReview.create, db.interviewReview.update,
    db.interviewReview.updateMany, db.interviewNote.upsert, db.roomInvite.create, db.roomInvite.updateMany,
    db.roomInvite.deleteMany, db.roomMember.create, db.roomMember.deleteMany, db.room.create, db.room.update, db.$transaction
];

describe.each(routes)('%s /:roomId%s', (method, path, body, owner, int, cand, outsider, soloOwner, guest) => {
    it.each([
        ['owner', COMPANY, owner], ['int', COMPANY, int], ['cand', COMPANY, cand], ['outsider', COMPANY, outsider],
        ['owner', SOLO, soloOwner], ['guest', SOLO, guest]
    ])('%s in room %i gets %i', async (who, room, status) => {
        const res = await call(who, method, `/${room}${path}`, body);
        expect(res.status).toBe(status);
        if (status >= 400) writes().forEach(w => expect(w).not.toHaveBeenCalled());
        if (['cand', 'outsider', 'guest'].includes(who)) {
            expect(res.text).not.toMatch(/PRIVATE-|tokenHash|"notes"|"members"|lookFor|SpotFinder/);
        }
        expect(res.text).not.toMatch(/PRIVATE-(email|password|json|other)|tokenHash/);
        if (path !== '/report') expect(res.text).not.toContain('PRIVATE-doc');
    });
});

it('every route needs a login, and unknown or plain rooms are 404', async () => {
    for (const [method, path, body] of routes) expect((await call('', method, `/2${path}`, body)).status).toBe(403);
    expect((await call('', 'POST', '', {})).status).toBe(403);
    expect((await call('', 'GET', '')).status).toBe(403);
    expect((await call('', 'POST', '/invites/accept', {})).status).toBe(403);
    expect((await call('owner', 'GET', '/999')).status).toBe(404);
    interviews = [];
    expect((await call('owner', 'GET', '/2')).status).toBe(404);
});

describe('what each role sees', () => {
    const publicKeys = ['aiEnabled', 'aiPaused', 'cancelledAt', 'candidateNotes', 'createdAt', 'endedAt', 'followUpCount', 'followUps', 'mode', 'pausedSeconds', 'problemId', 'question', 'revealedHints',
        'role', 'roomClosed', 'roomId', 'roundMinutes', 'shownProblem', 'stage', 'stageEndsAt', 'startedAt', 'startsAt', 'title', 'track', 'workLocksAt'];

    it('a candidate gets public fields and shared reviews only', async () => {
        const { body } = await call('cand', 'GET', '/2');
        expect(Object.keys(body).sort()).toEqual(['interview', 'reviews']);
        expect(Object.keys(body.interview).sort()).toEqual(publicKeys);
        expect(body.interview).toMatchObject({ role: 'CANDIDATE', mode: 'company' });
        expect(body.reviews).toEqual([
            { id: 2, author: 'AI', scores: aiScores, summary: 'shared feedback', createdAt: new Date(0).toISOString() }
        ]);
        expect(db.interviewNote.findMany).not.toHaveBeenCalled();
    });

    it('hides the problem from a candidate until the interview starts', async () => {
        const mine = interviews.find(i => i.roomId === COMPANY);
        mine.revealedHints = 1;
        const secret = /parking-lot|15 minutes/;
        for (const path of ['/2', '/2?only=interview', '']) {
            const res = await call('cand', 'GET', path);
            expect(res.text).not.toMatch(secret);
            const seen = path ? res.body.interview : res.body.interviews[0];
            expect(seen).toMatchObject({ problemId: null, followUps: [], followUpCount: 0 });
            expect((await call('int', 'GET', path)).text).toMatch(secret);
        }
        mine.startedAt = new Date(0);
        expect((await call('cand', 'GET', '/2')).body.interview).toMatchObject({ problemId: 'parking-lot', followUpCount: 4 });
        expect((await call('cand', 'GET', '/2')).body.interview.followUps).toHaveLength(1);
    });

    it('a candidate keeps the page of a finished interview, and it says that the room is closed', async () => {
        const mine = interviews.find(i => i.roomId === COMPANY);
        Object.assign(mine, { startedAt: new Date(0), endedAt: new Date(0) });
        const { body } = await call('cand', 'GET', '/2');
        expect(body.interview.roomClosed).toBe(true);
        expect(body.reviews).toHaveLength(1);
        expect((await call('int', 'GET', '/2')).body.interview.roomClosed).toBe(false);
        mine.endedAt = new Date();
        expect((await call('cand', 'GET', '/2')).body.interview.roomClosed).toBe(false);
    });

    it('a guest gets no reviews, not even shared ones', async () => {
        reviews.forEach(r => { r.shared = true; });
        const { body } = await call('guest', 'GET', '/1');
        expect(Object.keys(body.interview).sort()).toEqual(publicKeys);
        expect(body.reviews).toEqual([]);
        expect(db.interviewReview.findMany).not.toHaveBeenCalled();
    });

    it('interviewers are told how long the AI could talk, and nobody else', async () => {
        const voice = async (who: string, path: string) => (await call(who, 'GET', path)).body.interview;
        interviews.find(i => i.roomId === COMPANY).setup = { roundMinutes: 45 };
        expect((await voice('int', '/2')).voice).toBeNull(); // no voice on this server
        expect(interviewMinutes).not.toHaveBeenCalled();
        vi.stubEnv('LIVEKIT_API_KEY', 'k');
        vi.stubEnv('LIVEKIT_API_SECRET', 's');
        try {
            interviewMinutes.mockResolvedValue({ minutes: 0, again: new Date(0) });
            for (const who of ['owner', 'int']) {
                expect((await voice(who, '/2')).voice).toEqual({ minutes: 0, again: new Date(0).toISOString() });
                expect(interviewMinutes).toHaveBeenLastCalledWith(who, COMPANY, { adminId: 'owner', roundMinutes: 45 });
            }
            interviewMinutes.mockClear();
            for (const [who, path] of [['cand', '/2'], ['owner', '/1'], ['guest', '/1'], ['int', '/2?only=interview']] as const) {
                expect(await voice(who, path)).not.toHaveProperty('voice');
            }
            expect(interviewMinutes).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it('someone practising alone sees their own unshared AI review', async () => {
        expect((await call('owner', 'GET', '/1')).body.reviews).toMatchObject([{ id: 3, summary: 'solo feedback' }]);
    });

    it('interviewers get members, notes and every review in the report', async () => {
        const { body } = await call('int', 'GET', '/2/report');
        expect(body.members.map((m: any) => m.role)).toEqual(['OWNER', 'INTERVIEWER', 'CANDIDATE']);
        expect(body.notes).toMatchObject([{ authorId: 'int', authorName: 'Name int', body: 'PRIVATE-note' }]);
        expect(body.reviews.map((r: any) => r.id)).toEqual([1, 2]);
        expect(body.reviews[0].scores).toEqual(scores);
        expect(body).toMatchObject({ scoreFirst: false, document: 'PRIVATE-doc', code: Buffer.from('code').toString('base64') });
    });

    it('an interviewer sees what others think only after scoring, the owner always', async () => {
        reviews[0].authorId = 'other';
        notes.push({ ...notes[0], id: 2, authorId: 'other', body: 'PRIVATE-colleague' });
        for (const path of ['/2', '/2/report', '/2/notes']) {
            expect((await call('int', 'GET', path)).text).not.toMatch(/PRIVATE-(review|colleague)/);
            if (path !== '/2/notes') expect((await call('int', 'GET', path)).body.scoreFirst).toBe(true);
            expect((await call('owner', 'GET', path)).text).toMatch(/PRIVATE-(review|colleague)/);
        }
        await call('int', 'PUT', '/2/scorecard', card);
        expect((await call('int', 'GET', '/2/report')).text).toMatch(/PRIVATE-review[^]*|PRIVATE-colleague/);
        expect((await call('int', 'GET', '/2/report')).body.reviews).toHaveLength(3);
    });

    it('lists my interviews with public fields and my role', async () => {
        const mine = await call('cand', 'GET', '');
        expect(mine.body.interviews).toMatchObject([{ roomId: COMPANY, role: 'CANDIDATE' }]);
        expect(Object.keys(mine.body.interviews[0]).sort()).toEqual([...publicKeys, 'ownScore'].sort());
        expect(mine.body.interviews[0].ownScore).toBeNull();
        expect(mine.text).not.toMatch(/PRIVATE-/);
        expect(db.interview.findMany.mock.calls[0]![0].where.room).toEqual({
            OR: [{ adminId: 'cand' }, { members: { some: { userId: 'cand', role: { notIn: ['EDITOR', 'VIEWER'] } } } }]
        });
        expect((await call('outsider', 'GET', '')).body).toEqual({ interviews: [], nextBefore: null });
        expect((await call('owner', 'GET', '?before=30')).body.interviews.map((i: any) => i.roomId)).toEqual([2, 1]);
        expect((await call('owner', 'GET', '?before=x')).status).toBe(400);
    });

    it('unexpected errors do not reach the caller', async () => {
        db.interviewReview.findMany.mockRejectedValue(new Error('PRIVATE-sql'));
        const res = await call('cand', 'GET', '/2');
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ message: 'Something went wrong' });
    });
});

describe('creating', () => {
    it('makes nothing for an account that was deleted at that moment', async () => {
        db.$queryRaw.mockResolvedValue([{ password: 'deleted-account' }]);
        expect((await call('owner', 'POST', '', { mode: 'company', track: 'LLD', problemId: 'parking-lot' })).status).toBe(410);
        expect(db.room.create).not.toHaveBeenCalled();
        db.$queryRaw.mockReset();
    });

    const input = { track: 'LLD', problemId: 'parking-lot' };

    it.each([['company', 'PRIVATE'], ['solo', 'LINK']])('%s makes a %s room in one write, AI off', async (mode, visibility) => {
        const res = await call('u', 'POST', '', { ...input, mode });
        expect(res.status).toBe(201);
        expect(res.body.interview).toMatchObject({ roomId: 99, mode, role: 'OWNER', track: 'LLD', aiEnabled: false });
        expect(db.room.create).toHaveBeenCalledTimes(1);
        const { data } = db.room.create.mock.calls[0]![0];
        expect(data).toMatchObject({
            adminId: 'u', visibility, problemId: 'parking-lot',
            members: { create: [{ userId: 'u', role: 'OWNER' }] }, interview: { create: { aiEnabled: false } }
        });
        expect(data.slug).toMatch(/^lld-[0-9a-f-]{36}$/);
        // Practice is closed until it is shared
        expect([data.linkAccess, typeof data.shareKey]).toEqual(mode === 'solo' ? ['NONE', 'string'] : [undefined, 'undefined']);
    });

    it('turns the AI on only when asked', async () => {
        expect((await call('u', 'POST', '', { ...input, mode: 'company', aiEnabled: true })).body.interview.aiEnabled).toBe(true);
        expect((await call('u', 'POST', '', { ...input, mode: 'company', aiEnabled: 'false' })).status).toBe(400);
    });

    it.each([{ mode: 'company', track: 'LLD' }, { mode: 'company', problemId: 'parking-lot' }, { ...input }, { ...input, mode: 'solo', problemId: '../x' }, { ...input, mode: 'solo', track: 'X' }])(
        'refuses %j', async body => {
            expect((await call('u', 'POST', '', body)).status).toBe(400);
            expect(db.room.create).not.toHaveBeenCalled();
        });
});

describe('planning', () => {
    const DAY = 24 * 60 * 60_000;
    const mine = () => interviews.find(i => i.roomId === COMPANY);
    const room = () => rooms.find(r => r.id === COMPANY);
    const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();
    const put = (who: string, path: string, body: unknown) => call(who, 'PUT', `/2${path}`, body);

    it('an interview can be made with a time and without a question', async () => {
        const startsAt = inDays(3);
        const res = await call('u', 'POST', '', { mode: 'company', schedule: { ...plan, roundMinutes: undefined, startsAt } });
        expect(res).toMatchObject({ status: 201, body: { interview: { title: 'Backend round', startsAt, candidateEmail: 'c@test.dev', track: null, problemId: null } } });
        const { data } = db.room.create.mock.calls[0]![0];
        expect(data.slug).toMatch(/^room-[0-9a-f-]{36}$/);
        expect(data).toMatchObject({ visibility: 'PRIVATE', interview: { create: { startsAt: new Date(startsAt), candidateNotes: 'Bring water' } } });
        expect((await call('u', 'POST', '', { mode: 'solo', track: 'LLD', problemId: 'parking-lot', schedule: plan })).status).toBe(400);
        expect((await call('u', 'POST', '', { mode: 'solo' })).status).toBe(400);
    });

    it('the candidate reads the plan, but not the address or the question', async () => {
        const seen = await put('int', '/schedule', { ...plan, startsAt: inDays(1) });
        expect(seen.body.interview).toMatchObject({ role: 'INTERVIEWER', candidateEmail: 'c@test.dev', roundMinutes: 45 });
        for (const path of ['/2', '/2?only=interview', '', '/upcoming']) {
            const res = await call('cand', 'GET', path);
            expect(res.body.interview ?? res.body.interviews[0]).toMatchObject({ title: 'Backend round', candidateNotes: 'Bring water', startsAt: expect.any(String) });
            expect(res.text).not.toMatch(/candidateEmail|c@test.dev|candidateName|parking-lot/);
        }
        for (const path of ['', '/upcoming']) {
            const res = await call('int', 'GET', path);
            expect(res.body.interviews[0]).toMatchObject({ candidateEmail: 'c@test.dev', candidateName: 'Name cand' });
        }
        members = members.filter(m => m.userId !== 'cand');
        expect((await call('int', 'GET', '/upcoming')).body.interviews[0].candidateName).toBeNull();
        expect((await put('int', '/schedule', { ...plan, roundMinutes: 0 })).status).toBe(400);
        expect((await put('int', '/schedule', { ...plan, title: '' })).status).toBe(400);
    });

    it('changing the time and the question keeps the other part of the setup', async () => {
        mine().setup = { roundMinutes: 90, question: own };
        mine().revealedHints = 1;
        await put('int', '/schedule', plan);
        expect(mine().setup).toEqual({ roundMinutes: 45, question: own });
        expect((await put('int', '/question', { track: 'HLD', problemId: 'url-shortener' })).body.interview)
            .toMatchObject({ track: 'HLD', problemId: 'url-shortener', question: null, roundMinutes: 45, revealedHints: 0 });
        expect(mine().setup).toEqual({ roundMinutes: 45 });
        expect((await put('owner', '/question', { track: 'LLD', questionId: 1 })).body.interview).toMatchObject({ problemId: 'own-question', question: { title: own.title } });
        expect(mine().setup).toEqual({ roundMinutes: 45, question: own });
        expect((await call('cand', 'GET', '/2')).text).not.toMatch(/Coffee|url-shortener|own-question/);
        // Only your own finished questions
        expect((await put('int', '/question', { track: 'LLD', questionId: 1 })).status).toBe(404);
        expect((await put('owner', '/question', { track: 'LLD', questionId: 2 })).status).toBe(409);
        expect((await put('owner', '/question', { track: 'LLD' })).status).toBe(400);
    });

    it('takes the brief of the old problem out of the shared notes, and nothing else', async () => {
        room().document = '<div contenteditable="false"><div><span>System design practice</span><span>Easy</span></div><h1>OLD problem</h1><p>x</p>'
            + '<h3>Assumed scale</h3><ul><li>1</li></ul></div><div>my notes<br></div><div>more</div>';
        await put('int', '/question', { track: 'HLD', problemId: 'url-shortener' });
        expect(room().document).toBe('<div>my notes<br></div><div>more</div>');
        room().document = null;
        expect((await put('int', '/question', { track: 'HLD', problemId: 'url-shortener' })).status).toBe(200);
    });

    it('without a question, an interviewer shows problems to the candidate, also after the start', async () => {
        Object.assign(room(), { track: null, problemId: null });
        mine().setup = { roundMinutes: 90 };
        const shown = { screen: 'dsa', problemId: 'two-sum' };
        expect((await put('int', '/shown-problem', { shown })).body.interview).toMatchObject({ shownProblem: shown, roundMinutes: 90 });
        expect((await call('cand', 'GET', '/2')).text).not.toContain('two-sum'); // not before the start
        mine().startedAt = new Date();
        expect((await call('cand', 'GET', '/2')).body.interview.shownProblem).toEqual(shown);
        await put('owner', '/shown-problem', { shown: { screen: 'lld', problemId: 'elevator' } });
        expect((await call('cand', 'GET', '/2')).body.interview.shownProblem).toEqual({ screen: 'lld', problemId: 'elevator' });
        await put('int', '/shown-problem', { shown: null });
        expect((await call('cand', 'GET', '/2')).body.interview.shownProblem).toBeNull();
        expect(mine().setup.roundMinutes).toBe(90);

        expect((await put('cand', '/shown-problem', { shown })).status).toBe(403);
        for (const bad of [{ screen: 'board', problemId: 'two-sum' }, { screen: 'dsa', problemId: '<b>' }, { screen: 'dsa' }]) {
            expect((await put('int', '/shown-problem', { shown: bad })).status).toBe(400);
        }
    });

    it.each([
        ['answers', async () => {}], ['does not answer', () => new Promise(() => {})], ['fails', async () => { throw new Error('PRIVATE-livekit'); }]
    ])('the candidate gets the problem, and the AI too, when the voice service %s', async (_, voice) => {
        Object.assign(room(), { track: null, problemId: null });
        mine().startedAt = new Date();
        onAiChanged.mockImplementation(voice);
        const shown = { screen: 'dsa', problemId: 'two-sum' };
        const res = await call('int', 'PUT', '/2/shown-problem', { shown }, toggleBase);
        expect(res).toMatchObject({ status: 200, body: { interview: { shownProblem: shown } } });
        expect((await call('cand', 'GET', '/2')).body.interview.shownProblem).toEqual(shown);
        expect(onAiChanged).toHaveBeenCalledExactlyOnceWith(COMPANY);
        // Taking it away changes nothing for the AI, which keeps the last one
        expect((await call('int', 'PUT', '/2/shown-problem', { shown: null }, toggleBase)).status).toBe(200);
        expect(onAiChanged).toHaveBeenCalledTimes(1);
    });

    it('a chosen question takes the place of a shown problem', async () => {
        Object.assign(room(), { track: null, problemId: null });
        await put('int', '/shown-problem', { shown: { screen: 'dsa', problemId: 'two-sum' } });
        expect((await put('int', '/question', { track: 'LLD', problemId: 'elevator' })).body.interview).toMatchObject({ problemId: 'elevator', shownProblem: null });
        expect(mine().setup).toEqual({ roundMinutes: 60 });
    });

    it('nothing changes after the start, not even when it starts at that moment', async () => {
        // The route has read the interview, and then the interviewer presses Start
        db.$transaction.mockImplementation(async (fn: any) => { mine().startedAt = new Date(); return fn(db); });
        expect(await put('int', '/schedule', plan)).toMatchObject({ status: 409, body: { message: 'This interview has already started' } });
        expect((await put('int', '/question', { track: 'LLD', problemId: 'elevator' })).status).toBe(409);
        expect(mine()).toMatchObject({ title: null, setup: null });
        expect(room().problemId).toBe('parking-lot');
        expect(db.room.update).not.toHaveBeenCalled();
    });

    it('can be cancelled and put back', async () => {
        expect((await put('int', '/cancelled', { cancelled: true })).body.interview.cancelledAt).toEqual(expect.any(String));
        const at = mine().cancelledAt;
        await put('owner', '/cancelled', { cancelled: true });
        expect(mine().cancelledAt).toEqual(at);
        expect((await call('cand', 'GET', '/2')).body.interview.cancelledAt).toBe(at.toISOString());
        expect((await put('owner', '/cancelled', { cancelled: false })).body.interview.cancelledAt).toBeNull();
        expect((await put('owner', '/cancelled', {})).status).toBe(400);
    });

    it('cannot be cancelled once it started, but an old mistake can be undone', async () => {
        mine().startedAt = new Date();
        expect(await put('owner', '/cancelled', { cancelled: true })).toMatchObject({ status: 409, body: { message: 'This interview has already started' } });
        expect(mine().cancelledAt).toBeNull();
        mine().cancelledAt = new Date();
        expect((await put('owner', '/cancelled', { cancelled: false })).body.interview.cancelledAt).toBeNull();
        expect(mine().cancelledAt).toBeNull();
    });

    describe('for an email address', () => {
        const address = (emailAddress: string, status = 'verified') => ({ emailAddress, verification: { status } });
        const has = (...emailAddresses: unknown[]) => getUser.mockResolvedValue({ emailAddresses });
        const upcoming = async (who: string) => (await call(who, 'GET', '/upcoming')).body.interviews.map((i: any) => [i.roomId, i.role]);
        // What Clerk said is remembered, so each test has its own people
        let n = 0, ann: string;
        beforeEach(() => {
            ann = `ann-${++n}`;
            Object.assign(mine(), { candidateEmail: 'ann@test.dev', startsAt: new Date(Date.now() + DAY) });
        });

        it('is in the list of whoever signs in with it', async () => {
            has(address('Ann@Test.dev'), address('other@test.dev'));
            expect(await upcoming(ann)).toEqual([[COMPANY, 'CANDIDATE']]);
            expect(getUser).toHaveBeenCalledWith(ann);
            expect((await call(ann, 'GET', '/2')).body.interview.problemId).toBeNull(); // still secret
            expect((await call(ann, 'GET', '/2/notes')).status).toBe(403);
            expect(await upcoming(ann)).toHaveLength(1);
            expect(getUser).toHaveBeenCalledTimes(1);
            expect(members.filter(m => m.userId === ann)).toHaveLength(1);
        });

        it('needs the address to be confirmed, and to be theirs', async () => {
            has(address('ann@test.dev', 'unverified'), { emailAddress: 'ann@test.dev', verification: null }, address('ann_test.dev'));
            expect(await upcoming(ann)).toEqual([]);
            expect(mine().candidateAddedAt).toBeNull();
        });

        it('leaves out what was cancelled, ended, long ago or is only practice', async () => {
            has(address('ann@test.dev'));
            for (const change of [{ cancelledAt: new Date() }, { endedAt: new Date() }, { startsAt: new Date(Date.now() - DAY) }]) {
                const before = { ...mine() };
                Object.assign(mine(), change);
                expect(await upcoming(ann)).toEqual([]);
                Object.assign(mine(), before);
            }
            room().visibility = 'LINK';
            expect(await upcoming(ann)).toEqual([]);
            expect(members.some(m => m.userId === ann)).toBe(false);
        });

        it('keeps the role of someone who is already in', async () => {
            has(address('ann@test.dev'));
            members.push({ roomId: COMPANY, userId: ann, role: 'INTERVIEWER', user: user(ann) });
            expect(await upcoming(ann)).toEqual([[COMPANY, 'INTERVIEWER']]);
            room().adminId = `${ann}-owner`;
            mine().candidateAddedAt = null;
            expect(await upcoming(`${ann}-owner`)).toEqual([[COMPANY, 'OWNER']]);
        });

        it('someone who was removed stays out, until the address is given again', async () => {
            has(address('ann@test.dev'));
            await upcoming(ann);
            expect((await call('owner', 'DELETE', `/2/members/${ann}`)).status).toBe(200);
            expect(await upcoming(ann)).toEqual([]);
            const change = (candidateEmail: string) => put('owner', '/schedule', { ...plan, startsAt: inDays(1), candidateEmail });
            await change('ANN@test.dev'); // the same one
            expect(await upcoming(ann)).toEqual([]);
            await change('ben@test.dev');
            await change('ann@test.dev');
            expect(await upcoming(ann)).toHaveLength(1);
        });

        it('removing someone who came by link stops their address too, but not that of another person', async () => {
            const wrong = `${ann}-wrong`;
            members.push({ roomId: COMPANY, userId: wrong, role: 'CANDIDATE', user: user(wrong) });
            has(address('wrong@test.dev'));
            await call('owner', 'DELETE', `/2/members/${wrong}`);
            expect(mine().candidateAddedAt).toBeNull();
            has(address('ann@test.dev'));
            expect(await upcoming(ann)).toHaveLength(1);

            mine().candidateAddedAt = null;
            await call('owner', 'DELETE', `/2/members/${ann}`);
            expect(await upcoming(ann)).toEqual([]);

            mine().candidateAddedAt = null;
            members.push({ roomId: COMPANY, userId: `${ann}-who`, role: 'CANDIDATE', user: user(`${ann}-who`) });
            getUser.mockRejectedValue(new Error('down'));
            await call('owner', 'DELETE', `/2/members/${ann}-who`);
            expect(mine().candidateAddedAt).not.toBeNull();
        });

        it('the list still works when Clerk does not answer', async () => {
            getUser.mockRejectedValue(new Error('down'));
            expect(await upcoming('cand')).toEqual([[COMPANY, 'CANDIDATE']]);
            has(address('ann@test.dev'));
            expect(await upcoming(ann)).toHaveLength(1);
        });
    });

    it('invites last until a day after the interview, also when it is moved', async () => {
        const startsAt = inDays(10);
        const needed = Date.parse(startsAt) + 60 * 60_000 + DAY;
        mine().startsAt = new Date(startsAt);
        const make = (expiresInHours: number) => call('owner', 'POST', '/2/invites', { role: 'CANDIDATE', expiresInHours });
        expect(Date.parse((await make(1)).body.expiresAt)).toBe(needed);
        mine().startsAt = new Date();
        expect(Date.parse((await make(168)).body.expiresAt)).toBeGreaterThan(Date.now() + 6 * DAY);

        const expiry = (id: string) => invites.find(i => i.id === id).expiresAt.getTime();
        const [expired, used, elsewhere] = ['expired', 'used', 'elsewhere'].map(expiry);
        await put('int', '/schedule', { ...plan, roundMinutes: 60, startsAt });
        expect(expiry('good')).toBe(needed);
        expect(['expired', 'used', 'elsewhere'].map(expiry)).toEqual([expired, used, elsewhere]);
        await put('int', '/schedule', { ...plan, startsAt: inDays(1) });
        expect(expiry('good')).toBe(needed); // never shorter
    });

    it('lists what is coming up, soonest first', async () => {
        const make = (id: number, extra: object, visibility = 'PRIVATE') => {
            rooms.push({ ...room(), id, visibility, slug: `s${id}` });
            interviews.push({ ...mine(), id: id * 10, roomId: id, ...extra });
        };
        const at = (days: number) => ({ startsAt: new Date(Date.now() + days * DAY) });
        make(11, at(5)); make(12, at(1)); make(13, at(-0.4)); make(14, at(-0.6));
        make(15, { createdAt: new Date(Date.now() - 6 * DAY) }); make(16, { createdAt: new Date(Date.now() - 8 * DAY) });
        make(17, { ...at(2), endedAt: new Date() }); make(18, { ...at(2), cancelledAt: new Date() }); make(19, at(2), 'LINK');
        const { status, body } = await call('owner', 'GET', '/upcoming');
        expect(status).toBe(200);
        expect(body.interviews.map((i: any) => i.roomId)).toEqual([13, 12, 11, 15]);
        expect(db.interview.findMany.mock.calls[0]![0]).toMatchObject({ take: 100, orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }] });
        expect((await call('outsider', 'GET', '/upcoming')).body).toEqual({ interviews: [] });
        expect((await call('', 'GET', '/upcoming')).status).toBe(403);
    });

    it('every page still works without a question, and "use again" leaves the plan empty', async () => {
        Object.assign(room(), { track: null, problemId: null });
        for (const path of ['', '/report', '/notes', '/invites']) expect((await call('int', 'GET', `/2${path}`)).status).toBe(200);
        expect((await call('int', 'GET', '/2/guide')).body).toEqual({ guide: null, ownGuide: null });
        expect((await call('int', 'POST', '/2/hints', { current: 0 })).status).toBe(409);
        expect((await call('int', 'POST', '/2/again')).status).toBe(409);
        expect((await call('int', 'POST', '/2/review', { diagram: 'x' })).status).toBe(400);

        Object.assign(room(), { track: 'LLD', problemId: 'parking-lot' });
        Object.assign(mine(), { title: 'Old', startsAt: new Date(), candidateEmail: 'old@test.dev' });
        expect((await call('int', 'POST', '/2/again')).status).toBe(201);
        expect(JSON.stringify(db.room.create.mock.calls[0]![0].data)).not.toMatch(/Old|startsAt|old@/);
    });
});

describe('own questions', () => {
    const ask = (who: string, method: string, path = '', body?: unknown) => call(who, method, path, body, base, 'questions');
    const create = (extra = {}, who = 'owner') => call(who, 'POST', '', { mode: 'company', track: 'LLD', questionId: 1, ...extra });

    it('are private to their author', async () => {
        expect((await ask('', 'GET')).status).toBe(403);
        expect((await ask('owner', 'GET')).body.questions).toMatchObject([
            { id: 1, missing: [], question: own }, { id: 2, missing: ['a description', 'at least one requirement'] }
        ]);
        expect((await ask('int', 'GET')).body).toEqual({ questions: [] });
        expect((await ask('int', 'PUT', '/1', own)).status).toBe(404);
        expect((await ask('int', 'DELETE', '/1')).status).toBe(404);
        expect((await create({}, 'int')).status).toBe(404);
        expect(questions).toHaveLength(2);
    });

    it('can be saved empty, finished later and deleted', async () => {
        const made = await ask('owner', 'POST', '', {});
        expect(made).toMatchObject({ status: 201, body: { id: 9, missing: ['a title', 'a description', 'at least one requirement'] } });
        expect((await ask('owner', 'PUT', '/9', own)).body).toMatchObject({ id: 9, missing: [], question: own });
        expect((await ask('owner', 'PUT', '/9', { title: 'x'.repeat(121) })).status).toBe(400);
        expect((await ask('owner', 'DELETE', '/9')).status).toBe(200);
        expect((await ask('owner', 'DELETE', '/abc')).status).toBe(404);
    });

    it('a finished one is copied into the interview, a draft is refused', async () => {
        const res = await create({ roundMinutes: 90 });
        expect(res).toMatchObject({ status: 201, body: { interview: { problemId: 'own-question', roundMinutes: 90, question: { title: own.title } } } });
        expect(res.text).not.toContain('PRIVATE-');
        expect(db.room.create.mock.calls[0]![0].data.interview.create.setup).toEqual({ roundMinutes: 90, question: own });
        expect(await create({ questionId: 2 })).toMatchObject({
            status: 409, body: { message: 'This question is still a draft. It needs a description and at least one requirement.' }
        });
        for (const bad of [{ problemId: 'parking-lot' }, { track: 'HLD' }, { roundMinutes: 0 }, { roundMinutes: 50 }]) {
            expect((await create(bad)).status).toBe(400);
        }
        expect((await create({ questionId: undefined, problemId: 'own-question' })).status).toBe(400);
        expect(db.room.create).toHaveBeenCalledTimes(1);
    });

    it('the candidate sees the brief after the start, and never the private part', async () => {
        rooms.find(r => r.id === COMPANY).problemId = 'own-question';
        const row = interviews.find(i => i.roomId === COMPANY);
        row.setup = { roundMinutes: 45, question: own };
        for (const path of ['/2', '']) expect((await call('cand', 'GET', path)).text).not.toMatch(/Coffee|Add tea|PRIVATE-/);
        row.startedAt = new Date();
        const seen = await call('cand', 'GET', '/2');
        expect(seen.body.interview).toMatchObject({ question: { title: own.title, requirements: own.requirements }, followUps: [], followUpCount: 1 });
        expect(seen.text).not.toMatch(/Add tea|PRIVATE-/);
        await call('int', 'POST', '/2/hints', { current: 0 });
        expect((await call('cand', 'GET', '/2')).body.interview.followUps).toEqual(['Add tea']);
        expect((await call('cand', 'GET', '/2')).text).not.toContain('PRIVATE-');
        expect((await call('int', 'GET', '/2/guide')).body).toEqual({ guide: null, ownGuide: { notes: own.notes, followUps: own.followUps } });
        await call('int', 'POST', '/2/again');
        expect(db.room.create.mock.calls[0]![0].data).toMatchObject({
            adminId: 'int', problemId: 'own-question', visibility: 'PRIVATE', interview: { create: { setup: row.setup } }
        });
    });
});

describe('practice', () => {
    it('gives one clue at a time, only to the person practising', async () => {
        const clue = (current: number) => call('owner', 'POST', '/1/clues', { stage: 'CLARIFY', current });
        const first = await clue(0);
        expect(first.body.shown).toHaveLength(1);
        expect((await clue(0)).body).toEqual(first.body); // a second click
        expect((await clue(1)).body.shown).toHaveLength(2);
        expect((await call('owner', 'GET', '/1')).body.interview.clues.CLARIFY.shown).toHaveLength(2);
        expect((await call('guest', 'GET', '/1')).body.interview.clues).toBeUndefined();
        expect((await call('owner', 'GET', '/2')).body.interview.clues).toBeUndefined();
    });

    it.each(['EDITOR', 'VIEWER'])('shared with an %s shows no more than a guest sees', async role => {
        const asGuest = (await call('guest', 'GET', '/1')).body;
        const { role: _, ...publicPart } = asGuest.interview;
        rooms[0].shareKey = 'k'.repeat(43);
        expect((await call('guest', 'GET', '/1')).status).toBe(403);
        members.push({ roomId: SOLO, userId: 'friend', role, user: user('friend') });
        interviews.find(i => i.roomId === SOLO).endedAt = new Date();
        reviews.forEach(r => { r.shared = true; });
        const res = await call('friend', 'GET', '/1');
        expect(res.body.reviews).toEqual([]);
        expect(Object.keys(res.body.interview).sort()).toEqual(['role', ...Object.keys(publicPart)].sort());
        expect(res.text).not.toContain('PRIVATE-');
        for (const [method, path, body] of [
            ['GET', '/1/report'], ['GET', '/1/guide'], ['POST', '/1/clues', { stage: 'CLARIFY', current: 0 }], ['PUT', '/1/ai', { enabled: true }],
            ['PUT', '/1/notes', { body: 'x' }], ['PUT', '/1/scorecard', { scores, summary: 'x' }], ['POST', '/1/review', {}], ['POST', '/1/hints', { current: 0 }], ['GET', '/1/invites'], ['PUT', '/1/question', { track: 'LLD', problemId: 'parking-lot' }], ['POST', '/1/invites', { role: 'INTERVIEWER' }], ['DELETE', '/1/members/friend']
        ] as const) expect([path, (await call('friend', method, path, body)).status >= 400]).toEqual([path, true]);
    });

    it('unlocks the model answer after finishing', async () => {
        interviews.find(i => i.roomId === SOLO).endedAt = new Date();
        expect((await call('owner', 'GET', '/1/guide')).body.guide.entities).toBeDefined();
        expect((await call('guest', 'GET', '/1/guide')).status).toBe(403);
    });

    it('keeps the score you gave yourself', async () => {
        await call('owner', 'PUT', '/1/scorecard', card);
        const mine = (await call('owner', 'GET', '')).body.interviews.find((i: any) => i.roomId === SOLO);
        expect(mine.ownScore).toBeCloseTo(16 / 7);
        expect((await call('owner', 'GET', '/1/report')).body.reviews).toHaveLength(2);
    });
});

describe('removing a person', () => {
    it('an interviewer can remove candidates only, and nobody the owner', async () => {
        expect((await call('int', 'DELETE', '/2/members/owner')).status).toBe(404);
        expect((await call('owner', 'DELETE', '/2/members/owner')).status).toBe(404);
        expect((await call('int', 'DELETE', '/2/members/int')).status).toBe(404);
        expect((await call('owner', 'DELETE', '/2/members/int')).status).toBe(200);
        expect((await call('int', 'GET', '/2')).status).toBe(403);
    });

    it('someone who took over a round and interviews in it stays its interviewer', async () => {
        // They would see the scores of the others before giving their own
        rooms.find(r => r.id === COMPANY)!.adminId = 'int';
        expect((await call('int', 'DELETE', '/2/members/int')).status).toBe(404);
        expect(members.some(m => m.userId === 'int')).toBe(true);
        expect((await call('int', 'DELETE', '/2/members/cand')).status).toBe(200);
    });
});

it.each([['in the team', 'MEMBER', 200], ['from outside', null, 403]])('an interviewer %s changes the address of its candidate', async (_, role, status) => {
    Object.assign(interviews.find(i => i.roomId === COMPANY)!, { teamId: 7, candidateId: 5 });
    db.teamMember.findUnique.mockResolvedValue(role && { role });
    const plan = { title: 'Round', startsAt: null, candidateNotes: null, roundMinutes: 60 };
    expect((await call('int', 'PUT', '/2/schedule', { ...plan, candidateEmail: 'new@x.test' })).status).toBe(status);
    expect(db.candidate.updateMany.mock.calls).toEqual(role ? [[{ where: { id: 5, teamId: 7 }, data: { email: 'new@x.test' } }]] : []);
});

describe('invites', () => {
    it('returns the token once and stores only its hash', async () => {
        const res = await call('owner', 'POST', '/2/invites', { role: 'INTERVIEWER', expiresInHours: 1 });
        expect(Object.keys(res.body).sort()).toEqual(['expiresAt', 'id', 'role', 'token']);
        const { data } = db.roomInvite.create.mock.calls[0]![0];
        expect(data.tokenHash).toBe(sha(res.body.token));
        expect(JSON.stringify(data)).not.toContain(res.body.token);
        expect(data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);

        const list = await call('owner', 'GET', '/2/invites');
        expect(list.text).not.toContain(res.body.token);
        expect(list.text).not.toContain(data.tokenHash);
        expect((await accept('invited', res.body.token)).body).toEqual({ roomId: 2, role: 'INTERVIEWER', joined: true });
    });

    it.each([{ role: 'OWNER' }, { role: 'GUEST' }, {}, { role: 'CANDIDATE', expiresInHours: 9999 }])('refuses %j', async body => {
        expect((await call('owner', 'POST', '/2/invites', body)).status).toBe(400);
    });

    it('expired, used, revoked and unknown links all get the same answer', async () => {
        await call('owner', 'DELETE', '/2/invites/good');
        const answers = [];
        for (const c of ['a', 'c', 'd', 'z']) answers.push(await accept('late', token(c)));
        expect(answers.map(a => a.status)).toEqual([410, 410, 410, 410]);
        expect(new Set(answers.map(a => a.text)).size).toBe(1);
        expect(db.roomMember.create).not.toHaveBeenCalled();
        expect((await accept('late', 'short')).status).toBe(400);
    });

    it('two people racing for one link: one gets in', async () => {
        const results = await Promise.all([accept('racer1', token('a')), accept('racer2', token('a'))]);
        expect(results.map(r => r.status).sort()).toEqual([200, 410]);
        expect(members.filter(m => m.userId.startsWith('racer'))).toHaveLength(1);
    });

    it('a double click lets the same person in once, without an error', async () => {
        const results = await Promise.all([accept('double', token('a')), accept('double', token('a'))]);
        expect(results.map(r => r.status)).toEqual([200, 200]);
        expect(members.filter(m => m.userId === 'double')).toHaveLength(1);
    });

    it('joining through another link meanwhile keeps that role and this link', async () => {
        db.roomMember.create.mockImplementationOnce(async () => {
            members.push({ roomId: COMPANY, userId: 'both', role: 'INTERVIEWER', user: user('both') });
            throw { code: 'P2002' };
        });
        expect((await accept('both', token('a'))).body).toEqual({ roomId: 2, role: 'INTERVIEWER', joined: false });
        expect(invites[0].usedAt).toBeNull();
    });

    it.each([['owner', 'OWNER'], ['int', 'INTERVIEWER'], ['cand', 'CANDIDATE']])(
        '%s opening a candidate link keeps their role and does not use it up', async (who, role) => {
            expect((await accept(who, token('a'))).body).toEqual({ roomId: 2, role, joined: false });
            expect(invites[0].usedAt).toBeNull();
        });

    it('a candidate cannot become an interviewer', async () => {
        expect((await accept('cand', token('b'))).status).toBe(409);
        expect(members.find(m => m.userId === 'cand').role).toBe('CANDIDATE');
        expect(invites[1].usedAt).toBeNull();
    });

    it('cannot revoke a used invite or one from another room', async () => {
        expect((await call('int', 'DELETE', '/2/invites/used')).status).toBe(404);
        expect((await call('int', 'DELETE', '/2/invites/elsewhere')).status).toBe(404);
        expect(invites).toHaveLength(5);
    });

    it('limits attempts per person', async () => {
        for (let i = 0; i < 10; i++) expect((await accept('guesser', token('z'))).status).toBe(410);
        expect((await accept('guesser', token('a'))).status).toBe(429);
        expect((await accept('someone-else', token('a'))).status).toBe(200);
    });
});

describe('notes and scorecards', () => {
    it('writes notes only as yourself', async () => {
        await call('int', 'PUT', '/2/notes', { body: 'n', authorId: 'owner' });
        const key = { interviewId: 20, authorId: 'int' };
        expect(db.interviewNote.upsert).toHaveBeenCalledWith(expect.objectContaining({
            where: { interviewId_authorId: key }, create: { ...key, body: 'n' }, update: { body: 'n' }
        }));
        expect((await call('int', 'PUT', '/2/notes', { body: 'x'.repeat(50_001) })).status).toBe(400);
    });

    it('keeps one scorecard per interviewer, and editing hides it again', async () => {
        expect((await call('int', 'PUT', '/2/reviews/1/share', { shared: true })).status).toBe(200);
        expect((await call('cand', 'GET', '/2')).body.reviews).toHaveLength(2);
        expect((await call('int', 'PUT', '/2/scorecard', card)).body).toEqual({ id: 1, shared: false });
        expect((await call('cand', 'GET', '/2')).body.reviews).toHaveLength(1);
        expect((await call('owner', 'PUT', '/2/scorecard', card)).body).toEqual({ id: 50, shared: false });
        expect(reviews.at(-1)).toMatchObject({ author: 'HUMAN', authorId: 'owner', interviewId: 20 });
        expect(db.$transaction.mock.calls[0]![1]).toEqual({ isolationLevel: 'Serializable' });
    });

    it('retries a save that overlapped another, then gives up', async () => {
        db.$transaction.mockRejectedValueOnce({ code: 'P2034' });
        expect((await call('int', 'PUT', '/2/scorecard', card)).status).toBe(200);
        db.$transaction.mockRejectedValue({ code: 'P2034' });
        expect((await call('int', 'PUT', '/2/scorecard', card)).status).toBe(409);
    });

    it('only the author or owner shares a scorecard, and only in this interview', async () => {
        reviews[0].authorId = 'someone';
        expect((await call('int', 'PUT', '/2/reviews/1/share', { shared: true })).status).toBe(404);
        expect((await call('owner', 'PUT', '/2/reviews/4/share', { shared: true })).status).toBe(404);
        expect((await call('int', 'PUT', '/2/reviews/2/share', { shared: false })).status).toBe(200);
        expect((await call('owner', 'PUT', '/2/reviews/abc/share', { shared: true })).status).toBe(404);
        expect(reviews.filter(r => r.shared)).toEqual([]);
    });

    it.each([
        ['a missing item', aiScores], ['0', { ...scores, communication: 0 }], ['5', { ...scores, communication: 5 }],
        ['a fraction', { ...scores, communication: 1.5 }], ['an extra item', { ...scores, hire: 4 }]
    ])('refuses scores with %s', async (_name, bad) => {
        expect((await call('int', 'PUT', '/2/scorecard', { scores: bad, summary: 'x' })).status).toBe(400);
    });

    it('an AI review cannot score communication', () => {
        expect(AiReviewSchema.safeParse({ scores: aiScores, summary: 'x' }).success).toBe(true);
        expect(AiReviewSchema.safeParse({ scores, summary: 'x' }).success).toBe(false);
    });
});

describe('follow-ups', () => {
    it('a double click reveals one', async () => {
        const results = await Promise.all([1, 2].map(() => call('int', 'POST', '/2/hints', { current: 0 })));
        expect(results.map(r => r.status).sort()).toEqual([200, 409]);
        expect((await call('cand', 'GET', '/2')).body.interview.revealedHints).toBe(1);
    });

    it('the candidate sees only revealed text, and it stops at the last one', async () => {
        interviews.find(i => i.roomId === COMPANY).startedAt = new Date(0);
        const seen = async () => (await call('cand', 'GET', '/2')).body.interview;
        const { guide } = (await call('int', 'GET', '/2/guide')).body;
        const prompts = guide.followUps.map((f: any) => f.prompt);
        expect(await seen()).toMatchObject({ followUps: [], followUpCount: prompts.length });
        for (let current = 0; current < prompts.length; current++) {
            const res = await call('int', 'POST', '/2/hints', { current });
            expect(res.body).toEqual({ revealedHints: current + 1, followUps: prompts.slice(0, current + 1) });
            expect((await seen()).followUps).toEqual(prompts.slice(0, current + 1));
        }
        expect((await call('int', 'POST', '/2/hints', { current: prompts.length })).status).toBe(409);
    });
});

describe('AI interviewer', () => {
    it('turning it off in the real app closes its voice call', async () => {
        expect((await call('int', 'PUT', '/2/ai', { enabled: false })).status).toBe(200);
        expect(deleteRoom).toHaveBeenCalledWith('interview-2');
        deleteRoom.mockRejectedValueOnce(new Error('offline'));
        expect((await call('int', 'PUT', '/2/ai', { enabled: false })).status).toBe(502);
    });

    it('showing a problem and pausing in the real app reach its voice call', async () => {
        Object.assign(rooms.find(r => r.id === COMPANY), { track: null, problemId: null });
        Object.assign(interviews.find(i => i.roomId === COMPANY), { aiEnabled: true, startedAt: new Date() });
        await call('int', 'PUT', '/2/shown-problem', { shown: { screen: 'dsa', problemId: 'two-sum' } });
        const info = { aiEnabled: true, round: 'dsa', problemId: 'two-sum' };
        await vi.waitFor(() => expect(updateRoomMetadata).toHaveBeenLastCalledWith('interview-2', JSON.stringify({ ...info, paused: false })));
        expect((await call('int', 'PUT', '/2/ai/paused', { paused: true })).body).toEqual({ aiPaused: true });
        expect(updateRoomMetadata).toHaveBeenLastCalledWith('interview-2', JSON.stringify({ ...info, paused: true }));
        updateRoomMetadata.mockRejectedValueOnce(new Error('offline'));
        expect((await call('int', 'PUT', '/2/ai/paused', { paused: false })).status).toBe(502);
    });

    const ai = (who: string, enabled: unknown, room = COMPANY) => call(who, 'PUT', `/${room}/ai`, { enabled }, toggleBase);

    it('tells the candidate each time it changes', async () => {
        const seen = async () => (await call('cand', 'GET', '/2')).body.interview.aiEnabled;
        expect(await seen()).toBe(false);
        expect((await ai('int', true)).body).toEqual({ aiEnabled: true, aiPaused: false });
        expect(await seen()).toBe(true);
        expect(onAiDisabled).not.toHaveBeenCalled();
        expect((await ai('owner', false)).body).toEqual({ aiEnabled: false, aiPaused: false });
        expect(await seen()).toBe(false);
        expect(onAiDisabled).toHaveBeenCalledExactlyOnceWith(COMPANY);
    });

    it('a candidate or guest cannot switch it on or off', async () => {
        interviews.forEach(i => { i.aiEnabled = true; });
        for (const enabled of [true, false]) {
            expect((await ai('cand', enabled)).status).toBe(403);
            expect((await ai('guest', enabled, SOLO)).status).toBe(403);
        }
        expect(interviews.every(i => i.aiEnabled)).toBe(true);
        expect(onAiDisabled).not.toHaveBeenCalled();
    });

    it('says so when the AI could not be removed, and can be retried', async () => {
        onAiDisabled.mockRejectedValueOnce(new Error('PRIVATE-livekit'));
        const failed = await ai('owner', false);
        expect(failed.status).toBe(502);
        expect(failed.text).not.toContain('PRIVATE-');
        expect((await ai('owner', false)).status).toBe(200);
    });

    it('refuses anything but true or false', async () => {
        expect((await ai('owner', 'yes')).status).toBe(400);
        expect((await pause('owner', 'yes')).status).toBe(400);
    });

    const pause = (who: string, paused: unknown, room = COMPANY) => call(who, 'PUT', `/${room}/ai/paused`, { paused }, toggleBase);
    const company = () => interviews.find(i => i.roomId === COMPANY);

    it.each([
        ['owner', COMPANY, 200], ['int', COMPANY, 200], ['cand', COMPANY, 403], ['outsider', COMPANY, 403], ['', COMPANY, 403],
        ['owner', SOLO, 409], ['guest', SOLO, 403]
    ])('a pause from %s in room %i gets %i', async (who, room, status) => {
        interviews.forEach(i => { i.aiEnabled = true; });
        const res = await pause(who, true, room);
        expect(res.status).toBe(status);
        const isPaused = status === 200;
        expect(interviews.map(i => i.aiPaused)).toEqual([false, isPaused, false]);
        expect(onAiChanged).toHaveBeenCalledTimes(isPaused ? 1 : 0);
        if (isPaused) expect(res.body).toEqual({ aiPaused: true });
    });

    it('the candidate sees a pause, and turning the AI on ends it, also in a running call', async () => {
        const seen = async () => (await call('cand', 'GET', '/2')).body.interview.aiPaused;
        company().aiEnabled = true;
        await pause('int', true);
        expect(await seen()).toBe(true);
        expect((await pause('int', false)).body).toEqual({ aiPaused: false });
        expect(await seen()).toBe(false);
        await pause('int', true);
        onAiChanged.mockClear();
        onAiChanged.mockImplementation(() => new Promise(() => {})); // it does not wait for the voice service
        expect((await ai('owner', true)).body).toEqual({ aiEnabled: true, aiPaused: false });
        expect(await seen()).toBe(false);
        expect(onAiChanged).toHaveBeenCalledExactlyOnceWith(COMPANY);
    });

    it('practice has no call that could hear of it, and practice of a DSA problem has no AI at all', async () => {
        expect((await ai('owner', true, SOLO)).body).toEqual({ aiEnabled: true, aiPaused: false });
        interviews = [];
        expect((await ai('owner', true)).status).toBe(404);
        expect((await pause('owner', true)).status).toBe(404);
        expect(onAiChanged).not.toHaveBeenCalled();
    });

    it('an AI that is off cannot be paused', async () => {
        expect(await pause('int', true)).toMatchObject({ status: 409, body: { message: 'The AI interviewer is off for this interview' } });
        expect(company().aiPaused).toBe(false);
        expect(onAiChanged).not.toHaveBeenCalled();
    });

    it('says so when the voice service did not hear of a pause, and the same press works again', async () => {
        company().aiEnabled = true;
        for (const [paused, message] of [[true, 'has to pause'], [false, 'can go on']] as const) {
            onAiChanged.mockRejectedValueOnce(new Error('PRIVATE-livekit'));
            const failed = await pause('int', paused);
            expect(failed).toMatchObject({ status: 502, body: { message: expect.stringContaining(message) } });
            expect(failed.text).not.toContain('PRIVATE-');
            expect(company().aiPaused).toBe(paused);
            onAiChanged.mockClear();
            expect((await pause('int', paused)).status).toBe(200);
            expect(onAiChanged).toHaveBeenCalledTimes(1);
        }
    });

    it('the next candidate gets the AI too, but not the pause', async () => {
        Object.assign(company(), { aiEnabled: true, aiPaused: true });
        expect((await call('int', 'POST', '/2/again')).status).toBe(201);
        const { create } = db.room.create.mock.calls[0]![0].data.interview;
        expect(create.aiEnabled).toBe(true);
        expect(create).not.toHaveProperty('aiPaused');
    });
});
