import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallTicket, RecordingList } from '@repo/common/call';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn(), findUnique: vi.fn() },
    room: { findUnique: vi.fn(), findFirst: vi.fn() },
    interview: { findUnique: vi.fn(), updateMany: vi.fn() },
    roomMember: { deleteMany: vi.fn() },
    roomCall: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    callRecording: { findUnique: vi.fn(), findMany: vi.fn(), createMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn()
}));
/** Stream, with the few rules of it that matter here. */
const stream = vi.hoisted(() => ({
    options: [] as any[],
    listCallTypes: vi.fn(), createCallType: vi.fn(), updateCallType: vi.fn(), upsertUsers: vi.fn(),
    getOrCreate: vi.fn(), updateCallMembers: vi.fn(), get: vi.fn(), end: vi.fn(), kickUser: vi.fn(),
    startRecording: vi.fn(), stopRecording: vi.fn(), listRecordings: vi.fn(), deleteRecording: vi.fn()
}));
vi.mock('@stream-io/node-sdk', () => ({
    nsToMs: (ns: number) => Math.floor(ns / 1e6),
    StreamClient: class {
        constructor(...args: unknown[]) { stream.options.push(args); }
        upsertUsers = stream.upsertUsers;
        generateUserToken = ({ user_id, validity_in_seconds }: any) => `token-${user_id}-${validity_in_seconds}`;
        video = {
            listCallTypes: stream.listCallTypes, createCallType: stream.createCallType, updateCallType: stream.updateCallType,
            call: (type: string, id: string) => Object.fromEntries(
                (['getOrCreate', 'updateCallMembers', 'get', 'end', 'kickUser', 'startRecording', 'stopRecording', 'listRecordings', 'deleteRecording'] as const)
                    .map(name => [name, (request?: unknown) => stream[name](`${type}:${id}`, request)])
            )
        };
    }
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; },
    createClerkClient: () => ({ users: { getUser: async () => ({ emailAddresses: [] }) } })
}));

const SIMPLE = 1, COMPANY = 2, OTHER = 3;
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);
/** Half a millisecond more, because numbers this large are not exact. */
const ns = (at: Date) => at.getTime() * 1e6 + 5e5;
const refusal = (status: number, message = 'no', code?: number) =>
    Object.assign(new Error(message), { metadata: { responseCode: status }, code });
const timeout = () => Object.assign(new Error('PRIVATE-timeout'), { metadata: {} });

let rooms: any[], members: any[], interview: any, calls: any[], recordings: any[];
/** What Stream holds: call id -> its files. */
let files: Record<string, any[]>;
let people: Set<string>, ended: Set<string>, recording: boolean;

const roomRow = (r: any, userId?: string) => r && {
    ...r, members: members.filter(m => m.roomId === r.id && (!userId || m.userId === userId)),
    interview: r.id === COMPANY && interview ? interview : null
};
const file = (filename: string, startedAt: Date, minutes = 30) => ({
    filename, session_id: 'session', start_time: ns(startedAt), end_time: ns(new Date(startedAt.getTime() + minutes * MINUTE)),
    url: `https://stream.test/PRIVATE-link/${filename}`
});
const saved = (id: number, callId: string, extra = {}) => ({
    id, callId, sessionId: 'session', filename: `file-${id}`, startedAt: ago(2 * HOUR), endedAt: ago(HOUR), shared: false, ...extra
});

let server: Server, base: string;
beforeAll(async () => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'x', STREAM_API_KEY: 'key', STREAM_API_SECRET: 'PRIVATE-secret' });
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { vi.useRealTimers(); server.close(); });

let logged: string, clock = Date.now();
beforeEach(() => {
    vi.resetAllMocks();
    // Far enough apart that one test does not use up the joins another is allowed
    vi.useFakeTimers({ toFake: ['Date'], now: clock += 2 * MINUTE });
    logged = '';
    vi.spyOn(console, 'error').mockImplementation((...args) => { logged += args.map(String).join(' '); });
    process.env.STREAM_API_KEY = 'key';

    rooms = [
        { id: SIMPLE, slug: 'design chat', visibility: 'LINK', track: null },
        { id: COMPANY, slug: 'lld-0b6a683f-c31d-4ea6-b359-8da5d4dbdcd7', visibility: 'PRIVATE', track: 'LLD' },
        { id: OTHER, slug: 'room-0b6a683f-c31d-4ea6-b359-8da5d4dbdcd7', visibility: 'PRIVATE', track: null, adminId: 'someone' }
    ].map(r => ({ adminId: 'owner', shareKey: null, ...r }));
    members = [['int', 'INTERVIEWER'], ['cand', 'CANDIDATE']].map(([userId, role]) => ({ roomId: COMPANY, userId, role }));
    interview = {
        roomId: COMPANY, id: 20, title: 'Backend round', startsAt: null, startedAt: null, endedAt: null, cancelledAt: null,
        setup: null, room: { visibility: 'PRIVATE', track: 'LLD', problemId: 'parking-lot' }
    };
    calls = []; recordings = []; files = {}; people = new Set(); ended = new Set(); recording = false;

    db.user.findUnique.mockImplementation(async ({ where }: any) => ({ name: `Name ${where.id}` }));
    db.room.findUnique.mockImplementation(async ({ where, select }: any) =>
        roomRow(rooms.find(r => r.id === where.id || r.slug === where.slug), select.members?.where.userId));
    db.room.findFirst.mockImplementation(async ({ where }: any) =>
        rooms.find(r => (r.id === where.id || r.slug === where.slug) && r.visibility === where.visibility) ?? null);
    db.interview.findUnique.mockImplementation(async ({ where }: any) => where.roomId === COMPANY ? interview : null);
    db.roomMember.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = members.length;
        members = members.filter(m => m.roomId !== where.roomId || m.userId !== where.userId);
        return { count: before - members.length };
    });

    db.roomCall.findUnique.mockImplementation(async ({ where }: any) => {
        const row = calls.find(c => c.openRoomId === where.openRoomId);
        return row ? { id: row.id, createdAt: row.createdAt } : null;
    });
    db.roomCall.findFirst.mockImplementation(async ({ where }: any) => calls.filter(c => c.roomId === where.roomId && (!where.id || c.id === where.id)).at(-1) ?? null);
    db.roomCall.create.mockImplementation(async ({ data }: any) => {
        if (calls.some(c => c.openRoomId === data.openRoomId)) throw { code: 'P2002' };
        const row = { id: `00000000-0000-4000-8000-00000000000${calls.length}`, recordingsStarted: 0, recordedAt: null, createdAt: new Date(), ...data };
        calls.push(row);
        return { id: row.id };
    });
    db.roomCall.update.mockImplementation(async ({ where, data }: any) => {
        const row = calls.find(c => c.id === where.id);
        row.recordingsStarted += data.recordingsStarted.increment;
        row.recordedAt = data.recordedAt;
    });
    db.roomCall.updateMany.mockImplementation(async ({ where, data }: any) => {
        const row = calls.find(c => c.id === where.id && (!('openRoomId' in where) || c.openRoomId === where.openRoomId)
            && (!where.recordingsStarted || c.recordingsStarted > where.recordingsStarted.gt));
        if (row && 'openRoomId' in data) row.openRoomId = data.openRoomId;
        if (row && data.recordingsStarted) row.recordingsStarted -= data.recordingsStarted.decrement;
        return { count: row ? 1 : 0 };
    });
    db.roomCall.findMany.mockImplementation(async ({ where, select }: any) => {
        const userId = select.room.select.members.where.userId;
        return calls
            .filter(c => c.recordedAt && c.recordedAt >= where.recordedAt.gte)
            .map(c => ({ ...c, recordings: recordings.filter(r => r.callId === c.id), room: roomRow(rooms.find(r => r.id === c.roomId), userId) }))
            .filter(c => where.room.OR ? c.room.adminId === userId || c.room.members.length : c.roomId === where.room.id);
    });

    db.callRecording.findUnique.mockImplementation(async ({ where }: any) => {
        const row = recordings.find(r => r.id === where.id);
        return row && { ...row, call: { room: roomRow(rooms.find(r => r.id === calls.find(c => c.id === row.callId).roomId)) } };
    });
    db.callRecording.findMany.mockImplementation(async ({ where }: any) => recordings.filter(r => r.callId === where.callId));
    db.callRecording.createMany.mockImplementation(async ({ data, skipDuplicates }: any) => {
        expect(skipDuplicates).toBe(true);
        for (const row of data) {
            expect(JSON.stringify(row)).not.toContain('PRIVATE-link');
            if (!recordings.some(r => r.callId === row.callId && r.filename === row.filename)) {
                recordings.push({ id: 100 + recordings.length, shared: false, ...row });
            }
        }
    });
    db.callRecording.updateMany.mockImplementation(async ({ where, data }: any) => {
        const row = recordings.find(r => r.id === where.id);
        if (row) Object.assign(row, data);
        return { count: row ? 1 : 0 };
    });
    db.callRecording.deleteMany.mockImplementation(async ({ where }: any) => {
        const before = recordings.length;
        recordings = recordings.filter(r => r.id !== where.id);
        return { count: before - recordings.length };
    });
    db.$transaction.mockImplementation(async (work: any) => work(db));

    stream.listCallTypes.mockResolvedValue({ call_types: {} });
    stream.getOrCreate.mockImplementation(async (cid: string) => ({ call: { ended_at: ended.has(cid) ? 1 : undefined } }));
    stream.updateCallMembers.mockImplementation(async (_: string, { update_members = [], remove_members = [] }: any) => {
        update_members.forEach((m: any) => people.add(`${m.user_id} ${m.role}`));
        remove_members.forEach((id: string) => people.forEach(p => p.startsWith(`${id} `) && people.delete(p)));
    });
    stream.end.mockImplementation(async (cid: string) => { ended.add(cid); });
    stream.get.mockImplementation(async (cid: string) => ({ call: { recording, ended_at: ended.has(cid) ? 1 : undefined } }));
    stream.startRecording.mockImplementation(async () => { recording = true; });
    stream.stopRecording.mockImplementation(async () => { recording = false; });
    stream.listRecordings.mockImplementation(async (cid: string) => ({ recordings: files[cid.split(':')[1]!] ?? [] }));
});

async function call<T = any>(who: string, method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
        method,
        headers: { Authorization: who && `Bearer ${who}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) as T & { message?: string } };
}
const info = (who: string, room = COMPANY) => call(who, 'GET', `/rooms/${room}/call`);
const join = (who: string, room = COMPANY, callId?: string) => call<CallTicket>(who, 'POST', `/rooms/${room}/call`, { callId });
const end = (who: string, room = COMPANY) => call(who, 'DELETE', `/rooms/${room}/call`);
const record = (who: string, on: unknown, room = COMPANY) => call(who, 'PUT', `/rooms/${room}/call/recording`, { recording: on });
const list = (who: string, path = '/recordings') => call<RecordingList>(who, 'GET', path);

// First, while this process has not made the call type yet
it('makes its own call type once, and tries again after a failure', async () => {
    stream.listCallTypes.mockRejectedValueOnce(timeout());
    expect((await join('owner', SIMPLE)).status).toBe(502);
    expect((await join('owner', SIMPLE)).status).toBe(200);
    expect((await join('guest', SIMPLE)).status).toBe(200);
    expect(stream.createCallType).toHaveBeenCalledTimes(1);
    const { name, grants, settings } = stream.createCallType.mock.calls[0]![0];
    expect(name).toBe('quickdraw');
    expect(settings).toMatchObject({
        recording: { mode: 'available', quality: '720p' }, limits: { max_duration_seconds: 4 * 60 * 60, max_participants: 10 }
    });
    // The server does these, after checking who asks
    expect(JSON.stringify(grants)).not.toMatch(/recording|end-call|join-ended-call/);
    expect(grants.host).toContain('mute-users');
    expect(grants.call_member).not.toContain('mute-users');
    expect([grants.user, grants.guest, grants.anonymous, grants.admin, grants.moderator]).toEqual([[], [], [], [], []]);
    expect(stream.options).toEqual([['key', 'PRIVATE-secret', { timeout: 15_000 }]]);
});

describe('without keys', () => {
    beforeEach(() => { process.env.STREAM_API_KEY = ''; });

    it('says that calls are not available, and refuses everything else', async () => {
        expect((await info('cand')).body).toEqual({ available: false, host: false, opensAt: null, closed: false });
        for (const res of [
            await join('owner'), await end('owner'), await record('owner', true), await list('owner'), await list('owner', '/rooms/2/recordings'),
            await call('owner', 'GET', '/recordings/1/link'), await call('owner', 'PUT', '/recordings/1/share', { shared: true }),
            await call('owner', 'DELETE', '/recordings/1')
        ]) {
            expect(res.status).toBe(501);
            expect(res.body.message).toBe('Video calls are not set up on this server yet');
        }
        expect(calls).toEqual([]);
    });

    it('does not get in the way of removing a member', async () => {
        expect((await call('owner', 'DELETE', '/interviews/2/members/cand')).status).toBe(200);
        expect(db.roomCall.findUnique).not.toHaveBeenCalled();
    });
});

describe('who may do what', () => {
    it('needs a login, a room, and access to it', async () => {
        for (const res of [await info(''), await join(''), await end(''), await record('', true), await list('')]) expect(res.status).toBe(403);
        for (const res of [await info('stranger'), await join('stranger'), await end('stranger'), await list('stranger', '/rooms/2/recordings')]) {
            expect(res.status).toBe(403);
        }
        expect((await join('owner', 99)).status).toBe(404);
        // The router sits at the root. Other addresses keep their own rules.
        expect((await call('', 'GET', '/room/nothing-here')).status).not.toBe(403);
        expect(stream.getOrCreate).not.toHaveBeenCalled();
    });

    it.each([['owner', COMPANY, true], ['int', COMPANY, true], ['cand', COMPANY, false], ['owner', SIMPLE, true], ['guest', SIMPLE, false]])(
        '%s in room %i joins, host: %s', async (who, room, host) => {
            expect((await info(who, room)).body).toEqual({ available: true, host, opensAt: null, closed: false });
            const res = await join(who, room);
            expect(res.body).toEqual({
                apiKey: 'key', token: `token-${who}-3600`, callType: 'quickdraw', callId: calls[0].id, userId: who, name: `Name ${who}`, host
            });
            expect([...people]).toEqual([`${who} ${host ? 'host' : 'call_member'}`]);
            expect(stream.upsertUsers).toHaveBeenCalledWith([{ id: who, name: `Name ${who}`, role: 'user' }]);
            expect(res.text).not.toContain('PRIVATE-');
        });

    it('only hosts record and end', async () => {
        await join('cand');
        expect((await record('cand', true)).status).toBe(403);
        expect((await end('cand')).status).toBe(403);
        expect((await record('int', 'yes')).status).toBe(400);
        expect(stream.startRecording).not.toHaveBeenCalled();
        expect(calls[0].openRoomId).toBe(COMPANY);
    });

    it('limits how often one person may join', async () => {
        for (let i = 0; i < 20; i++) await join('eager', SIMPLE);
        expect((await join('eager', SIMPLE)).status).toBe(429);
        expect((await join('calm', SIMPLE)).status).toBe(200);
    });
});

describe('when a candidate may join', () => {
    it('from 15 minutes before the start, an interviewer always', async () => {
        interview.startsAt = new Date(Date.now() + 16 * MINUTE);
        expect((await info('cand')).body.opensAt).toBe(new Date(interview.startsAt.getTime() - 15 * MINUTE).toISOString());
        const early = await join('cand');
        expect(early).toMatchObject({ status: 403, body: { message: 'The call opens 15 minutes before the interview' } });
        expect(early.text).not.toContain('token-');
        expect(calls).toEqual([]);
        expect((await info('int')).body.opensAt).toBeNull();
        const { callId } = (await join('int')).body;
        // Knowing the id of the call does not help either
        expect((await join('cand', COMPANY, callId)).status).toBe(403);

        interview.startsAt = new Date(Date.now() + 14 * MINUTE);
        expect((await info('cand')).body.opensAt).toBeNull();
        expect((await join('cand')).status).toBe(200);
    });

    it('at once when the interviewer started early', async () => {
        interview.startsAt = new Date(Date.now() + DAY);
        interview.startedAt = new Date();
        expect((await join('cand')).status).toBe(200);
    });

    it('nobody after it was cancelled', async () => {
        interview.cancelledAt = new Date();
        for (const who of ['cand', 'owner']) {
            expect((await info(who)).body).toMatchObject({ closed: true });
            expect(await join(who)).toMatchObject({ status: 403, body: { message: 'This interview was cancelled' } });
        }
        expect(calls).toEqual([]);
    });

    it('after the end only while the call of the interview is open', async () => {
        await join('owner');
        calls[0].createdAt = ago(HOUR);
        interview.startedAt = ago(HOUR);
        interview.endedAt = ago(MINUTE);
        expect((await info('cand')).body.closed).toBe(false);
        expect((await join('cand')).status).toBe(200);
        await end('owner');
        expect((await info('cand')).body.closed).toBe(true);
        expect(await join('cand')).toMatchObject({ status: 403, body: { message: 'This interview has ended' } });
        expect(calls).toHaveLength(1);
    });

    it('nor a day after the start when nobody pressed Finish', async () => {
        const { callId } = (await join('cand')).body;
        interview.startedAt = ago(DAY + HOUR);
        expect((await info('cand')).body.closed).toBe(true);
        expect((await join('cand')).status).toBe(403);
        expect((await join('cand', COMPANY, callId)).status).toBe(200);
        expect((await join('owner')).status).toBe(200);
    });

    it('never into a call that was opened after the end', async () => {
        interview.startedAt = ago(HOUR);
        interview.endedAt = ago(MINUTE);
        const { status, body: { callId } } = await join('owner');
        expect(status).toBe(200);
        expect((await info('cand')).body.closed).toBe(true);
        expect((await join('cand')).status).toBe(403);
        expect((await join('cand', COMPANY, callId)).status).toBe(403);
        expect((await join('int')).status).toBe(200);
        expect([...people]).toEqual(['owner host', 'int host']);
    });

    it('not long after the end, though someone still in the call can stay', async () => {
        const { callId } = (await join('cand')).body;
        interview.startedAt = calls[0].createdAt = ago(HOUR);
        interview.endedAt = ago(14 * MINUTE);
        expect((await join('cand')).status).toBe(200);
        interview.endedAt = ago(16 * MINUTE); // the interviewers may be talking about them now
        expect((await info('cand')).body.closed).toBe(true);
        expect((await join('cand')).status).toBe(403);
        expect((await join('cand', COMPANY, callId)).status).toBe(200);
        expect((await join('owner')).status).toBe(200);
    });

    it('cancelling ends the call that is open', async () => {
        await join('owner');
        db.interview.updateMany.mockResolvedValue({ count: 1 });
        expect((await call('owner', 'PUT', '/interviews/2/cancelled', { cancelled: true })).status).toBe(200);
        await vi.waitFor(() => expect(ended.has(`quickdraw:${calls[0].id}`)).toBe(true));
        expect(calls[0].openRoomId).toBeNull();
    });

    it('practice rooms have no such rules', async () => {
        interview.room.visibility = 'LINK';
        interview.endedAt = interview.startsAt = new Date(Date.now() + DAY);
        expect((await join('cand')).status).toBe(200);
    });
});

describe('one call per room', () => {
    it('two people joining together end up in the same one', async () => {
        const [a, b] = await Promise.all([join('owner'), join('cand')]);
        expect([a.status, b.status]).toEqual([200, 200]);
        expect(a.body.callId).toBe(b.body.callId);
        expect(calls).toHaveLength(1);
    });

    it('ending it frees the room, and an old token cannot be renewed', async () => {
        const first = (await join('owner')).body.callId;
        expect((await join('cand', COMPANY, first)).body.callId).toBe(first);
        stream.end.mockImplementationOnce(async () => { expect(calls[0].openRoomId).toBeNull(); });
        expect((await end('int')).body).toEqual({ success: true });

        expect((await join('cand', COMPANY, first)).status).toBe(409);
        expect(calls).toHaveLength(1);
        const second = (await join('owner')).body.callId;
        expect(second).not.toBe(first);
        expect((await join('cand', COMPANY, first)).status).toBe(409);
        expect(calls).toHaveLength(2);
    });

    it('renewing asks the video service for nothing', async () => {
        const { callId } = (await join('cand')).body;
        stream.getOrCreate.mockClear();
        expect((await join('cand', COMPANY, callId)).status).toBe(200);
        expect(stream.getOrCreate).not.toHaveBeenCalled();
        expect((await join('cand', COMPANY, 'x')).status).toBe(400);
    });

    it('opens a new one when Stream ended the last at the time limit', async () => {
        const first = (await join('owner')).body.callId;
        ended.add(`quickdraw:${first}`);
        const second = await join('cand');
        expect(second.status).toBe(200);
        expect(second.body.callId).not.toBe(first);
        expect(calls.map(c => c.openRoomId)).toEqual([null, COMPANY]);

        // But a candidate cannot do that once the interview is over
        interview.endedAt = new Date();
        ended.add(`quickdraw:${second.body.callId}`);
        expect((await join('cand')).status).toBe(403);
        expect(calls).toHaveLength(2);
    });

    it('gives no token when the call was ended or the person removed meanwhile', async () => {
        stream.updateCallMembers.mockImplementationOnce(async () => { calls[0].openRoomId = null; });
        expect((await join('cand')).status).toBe(409);
        await vi.waitFor(() => expect(ended.has(`quickdraw:${calls[0].id}`)).toBe(true));

        await join('owner');
        stream.updateCallMembers.mockImplementationOnce(async () => {
            people.add('cand call_member');
            members = members.filter(m => m.userId !== 'cand');
        });
        expect((await join('cand')).status).toBe(403);
        await vi.waitFor(() => expect(stream.kickUser).toHaveBeenCalled());
        expect([...people]).toEqual(['owner host']);
    });
});

describe('ending', () => {
    it('tries three times, and can be pressed again when that fails', async () => {
        await join('owner');
        stream.end.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(refusal(500));
        expect((await end('owner')).status).toBe(200);
        expect(stream.end).toHaveBeenCalledTimes(3);

        await join('owner');
        stream.end.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(timeout()).mockRejectedValueOnce(timeout());
        const failed = await end('owner');
        expect(failed.status).toBe(502);
        expect(failed.text).not.toContain('PRIVATE-');
        expect(ended.has(`quickdraw:${calls[1].id}`)).toBe(false);
        expect((await end('owner')).status).toBe(200);
        expect(ended.has(`quickdraw:${calls[1].id}`)).toBe(true);
    });

    it('a second try ends the call it was about, not a newer one', async () => {
        const first = (await join('owner')).body.callId;
        const endOne = (callId: unknown) => call('owner', 'DELETE', `/rooms/${COMPANY}/call`, { callId });
        stream.end.mockRejectedValueOnce(refusal(403));
        expect((await endOne(first)).status).toBe(502);
        const second = (await join('int')).body.callId;
        expect((await endOne(first)).status).toBe(200);
        expect([ended.has(`quickdraw:${first}`), ended.has(`quickdraw:${second}`)]).toEqual([true, false]);
        expect(calls[1].openRoomId).toBe(COMPANY);
        expect((await endOne('x')).status).toBe(400);
    });

    it('is fine when nobody joined, or it already ended', async () => {
        expect((await end('owner')).status).toBe(200);
        expect(stream.end).not.toHaveBeenCalled();
        await join('owner');
        stream.end.mockRejectedValueOnce(refusal(404));
        expect((await end('owner')).status).toBe(200);
        ended.add(`quickdraw:${calls[0].id}`);
        stream.end.mockRejectedValueOnce(refusal(400));
        expect((await end('owner')).status).toBe(200);
    });
});

describe('removing a member', () => {
    const remove = () => call('owner', 'DELETE', '/interviews/2/members/cand');

    it('takes them out of the open call, without blocking them', async () => {
        await join('owner'); await join('cand');
        expect((await remove()).status).toBe(200);
        await vi.waitFor(() => expect(stream.kickUser).toHaveBeenCalledWith(`quickdraw:${calls[0].id}`, { user_id: 'cand' }));
        expect([...people]).toEqual(['owner host']);
    });

    it('works when the video service or the database does not', async () => {
        await join('cand');
        stream.updateCallMembers.mockRejectedValue(refusal(400));
        expect((await remove()).status).toBe(200);
        await vi.waitFor(() => expect(logged).toContain('remove a person'));

        members.push({ roomId: COMPANY, userId: 'cand', role: 'CANDIDATE' });
        db.roomCall.findUnique.mockRejectedValue(new Error('db down'));
        expect((await remove()).status).toBe(200);
        await vi.waitFor(() => expect(logged).toContain('db down'));
    });
});

describe('starting and stopping a recording', () => {
    it('needs an open call, and counts what Stream accepted', async () => {
        expect((await record('int', true)).status).toBe(409);
        expect((await record('int', false)).body).toEqual({ recording: false });
        await join('int');
        expect((await record('int', true)).body).toEqual({ recording: true });
        expect(stream.startRecording).toHaveBeenCalledWith(expect.any(String), { recording_type: 'composite' });
        expect(calls[0].recordingsStarted).toBe(1);
        expect(calls[0].recordedAt).toBeInstanceOf(Date);
        expect((await record('int', false)).body).toEqual({ recording: false });
        expect(recording).toBe(false);
    });

    it('two interviewers pressing it make one recording', async () => {
        await join('int');
        await record('int', true);
        stream.startRecording.mockRejectedValueOnce(refusal(400));
        expect((await record('owner', true)).body).toEqual({ recording: true });
        stream.get.mockResolvedValueOnce({ call: { recording: false } }); // Stream can be a moment behind
        stream.startRecording.mockRejectedValueOnce(refusal(400, 'recording has already started'));
        expect((await record('owner', true)).status).toBe(200);
        expect(calls[0].recordingsStarted).toBe(1);

        recording = false; // someone else stopped it already
        stream.stopRecording.mockRejectedValueOnce(refusal(400));
        expect((await record('owner', false)).body).toEqual({ recording: false });
    });

    it.each([['was lost', timeout()], ['was a server error', refusal(502)]])('counts one that started although the answer %s', async (_, error) => {
        await join('int');
        stream.startRecording.mockImplementationOnce(async () => { recording = true; throw error; });
        expect((await record('int', true)).status).toBe(200);
        expect(calls[0].recordingsStarted).toBe(1);
    });

    it('never says it records when it does not', async () => {
        await join('int');
        stream.startRecording.mockRejectedValueOnce(refusal(400, 'the call has already ended'));
        expect((await record('int', true)).status).toBe(502);
        expect(calls[0].recordingsStarted).toBe(0);
    });

    it('says so when it did not start or stop', async () => {
        await join('int');
        stream.startRecording.mockRejectedValueOnce(refusal(400, 'PRIVATE', 103));
        expect(await record('int', true)).toMatchObject({ status: 409, body: { message: 'Nobody is in the call yet, so there is nothing to record' } });
        stream.startRecording.mockRejectedValueOnce(timeout());
        expect((await record('int', true)).status).toBe(502);
        expect(calls[0].recordingsStarted).toBe(0);
        await record('int', true);
        stream.stopRecording.mockRejectedValueOnce(timeout());
        expect((await record('int', false)).status).toBe(502);
    });

    it('does not go on recording what could not be written down', async () => {
        await join('int');
        db.roomCall.update.mockRejectedValueOnce(new Error('db down'));
        expect((await record('int', true)).status).toBe(500);
        expect(recording).toBe(false);
    });
});

describe('the list of recordings', () => {
    const past = (id: string, extra = {}) => ({ id, roomId: COMPANY, openRoomId: null, recordingsStarted: 1, recordedAt: ago(2 * HOUR), ...extra });

    it('finds new files once, with real dates, and stores no link', async () => {
        calls = [past('a')];
        const startedAt = ago(2 * HOUR);
        files.a = [file('one', startedAt)];
        const res = await list('int');
        expect(res.body).toEqual({
            recordings: [{
                id: 100, roomId: COMPANY, title: 'Backend round', startedAt: startedAt.toISOString(),
                endedAt: new Date(startedAt.getTime() + 30 * MINUTE).toISOString(),
                keptUntil: new Date(startedAt.getTime() + 30 * MINUTE + 14 * DAY).toISOString(), canManage: true, shared: false, audience: 'candidate', key: 'a'
            }],
            processing: [], incomplete: false
        });
        expect(res.text + JSON.stringify(recordings) + logged).not.toContain('PRIVATE-link');
        await list('int'); await list('owner', '/rooms/2/recordings');
        expect(stream.listRecordings).toHaveBeenCalledTimes(1);
        expect(recordings).toHaveLength(1);
    });

    it('two people opening it together save a file once, and sharing survives another look', async () => {
        calls = [past('a', { recordingsStarted: 2 })];
        files.a = [file('one', ago(2 * HOUR))];
        await Promise.all([list('int'), list('owner')]);
        expect(recordings).toHaveLength(1);
        recordings[0].shared = true;
        expect((await list('int')).body.recordings[0]!.shared).toBe(true);
    });

    it('shows what is still being made, for five hours and to hosts only', async () => {
        calls = [past('a')];
        expect((await list('int')).body.processing).toEqual([{ roomId: COMPANY, title: 'Backend round', startedAt: calls[0].recordedAt.toISOString() }]);
        expect((await list('cand')).body).toEqual({ recordings: [], processing: [], incomplete: false });
        calls[0].recordedAt = ago(6 * HOUR);
        expect((await list('int')).body.processing).toEqual([]);
    });

    it('still finds a file days later, when nobody looked before', async () => {
        calls = [past('a', { recordedAt: ago(5 * DAY) })];
        files.a = [file('one', ago(5 * DAY))];
        expect((await list('int')).body.recordings).toHaveLength(1);
    });

    it('looks for the second file of a recording longer than two hours', async () => {
        calls = [past('a', { recordedAt: ago(4 * HOUR) })];
        files.a = [file('one', ago(4 * HOUR), 120)];
        expect((await list('int')).body.recordings).toHaveLength(1);
        files.a.push(file('two', ago(2 * HOUR), 50));
        const { recordings: found } = (await list('int')).body;
        expect(found.map(r => r.startedAt)).toEqual([...found.map(r => r.startedAt)].sort().reverse());
        expect(found).toHaveLength(2);
    });

    it('leaves out files that Stream has deleted by now', async () => {
        calls = [past('a')];
        recordings = [saved(1, 'a', { startedAt: ago(15 * DAY), endedAt: ago(14 * DAY + HOUR) }), saved(2, 'a', { endedAt: ago(13 * DAY) })];
        expect((await list('int')).body.recordings.map(r => r.id)).toEqual([2]);
        expect((await call('int', 'GET', '/recordings/1/link')).status).toBe(404);
    });

    it('one call that fails hides nothing else, and at most ten are asked at once', async () => {
        calls = Array.from({ length: 25 }, (_, i) => past(`c${i}`));
        calls.forEach(c => { files[c.id] = [file('one', ago(HOUR))]; });
        let asking = 0, most = 0;
        stream.listRecordings.mockImplementation(async (cid: string) => {
            most = Math.max(most, ++asking);
            await new Promise(r => setTimeout(r, 5));
            asking--;
            if (cid.endsWith(':c3')) throw timeout();
            return { recordings: files[cid.split(':')[1]!] };
        });
        const { body } = await list('int');
        expect(body.recordings).toHaveLength(24);
        expect(body.incomplete).toBe(true);
        expect(most).toBe(10);
    });

    it('a call that nobody joined has no files, which is not a failure', async () => {
        calls = [past('a')];
        stream.listRecordings.mockRejectedValue(refusal(404));
        expect((await list('int')).body).toMatchObject({ recordings: [], incomplete: false });
    });

    it('everyone but the hosts sees shared ones only, and only of their rooms', async () => {
        calls = [past('a', { recordingsStarted: 3 }), past('b', { roomId: SIMPLE }), past('c', { roomId: OTHER })];
        files.a = [file('PRIVATE-new', ago(HOUR))];
        recordings = [saved(1, 'a'), saved(2, 'a', { shared: true }), saved(3, 'b', { shared: true }), saved(4, 'c', { shared: true }), saved(5, 'b')];
        const seen = await list('cand');
        expect(seen.body).toEqual({ recordings: [expect.objectContaining({ id: 2, canManage: false })], processing: [], incomplete: false });
        for (const field of ['shared', 'audience', 'key']) expect(seen.body.recordings[0]).not.toHaveProperty(field);
        expect(seen.text).not.toContain('PRIVATE-');
        expect(stream.listRecordings).not.toHaveBeenCalled();
        expect((await list('cand', '/rooms/2/recordings')).body.recordings.map(r => r.id)).toEqual([2]);
        expect((await list('guest')).body.recordings).toEqual([]);
        expect((await list('owner')).body.recordings).toHaveLength(5);
        expect((await list('owner', '/rooms/1/recordings')).body.recordings.map(r => r.id).sort()).toEqual([3, 5]);
    });

    it('has a readable title for every room', async () => {
        interview.title = null;
        calls = [past('a'), past('b', { roomId: SIMPLE }), past('c', { roomId: OTHER })];
        rooms[2].adminId = 'owner';
        recordings = [saved(1, 'a'), saved(2, 'b'), saved(3, 'c')];
        const titles = Object.fromEntries((await list('owner')).body.recordings.map(r => [r.id, r.title]));
        expect(titles).toEqual({ 1: 'LLD interview', 2: 'design chat', 3: 'Room 3' });
    });
});

describe('a recording shared in an ordinary room', () => {
    const KEY = '7d9f0c1e-52b1-4c39-9a55-0f7f0a6f4d21', OTHER_KEY = '1b0a7c52-9f0e-4c0b-8a0d-3f2f5f0b6c11';
    const listed = async (who: string, query = '') => (await list(who, `/rooms/${SIMPLE}/recordings${query}`)).body.recordings.map(r => r.id);
    const link = (who: string, id: number, query = '') => call(who, 'GET', `/recordings/${id}/link${query}`);
    beforeEach(() => {
        calls = [KEY, OTHER_KEY].map(id => ({ id, roomId: SIMPLE, openRoomId: null, recordingsStarted: 1, recordedAt: ago(HOUR) }));
        recordings = [saved(1, KEY, { shared: true }), saved(2, OTHER_KEY, { shared: true }), saved(3, KEY)];
        files = { [KEY]: [file('file-1', ago(HOUR)), file('file-3', ago(HOUR))], [OTHER_KEY]: [file('file-2', ago(HOUR))] };
    });

    it('opens for a guest with the key of its call, and only that one', async () => {
        expect(await listed('guest', `?key=${KEY}`)).toEqual([1]);
        expect((await link('guest', 1, `?key=${KEY}`)).body).toEqual({ url: 'https://stream.test/PRIVATE-link/file-1' });
        for (const id of [2, 3]) expect((await link('guest', id, `?key=${KEY}`)).status).toBe(404);
        expect((await list('guest', `/rooms/${SIMPLE}/recordings?key=${KEY}`)).text).not.toContain(KEY);
        expect((await call('guest', 'PUT', `/recordings/1/share?key=${KEY}`, { shared: false })).status).toBe(403);
    });

    it.each(['', '?key=', '?key=x', `?key=${OTHER_KEY}`, `?key=${KEY}&key=${KEY}`])('looks missing to a guest with "%s"', async query => {
        expect(await listed('guest', query)).not.toContain(1);
        const missing = await link('guest', 99, query);
        expect(missing.status).toBe(404);
        expect(await link('guest', 1, query)).toEqual(missing);
        expect(await call('guest', 'DELETE', `/recordings/1${query}`)).toEqual(missing);
        expect(recordings).toHaveLength(3);
    });

    it('needs no key from the owner or a member, and a wrong one does no harm', async () => {
        members.push({ roomId: SIMPLE, userId: 'member', role: 'CANDIDATE' });
        for (const query of ['', '?key=x', `?key=${OTHER_KEY}`]) {
            expect((await listed('owner', query)).sort()).toEqual([1, 2, 3]);
            expect((await listed('member', query)).sort()).toEqual([1, 2]);
            for (const who of ['owner', 'member']) expect((await link(who, 1, query)).status).toBe(200);
        }
    });

    it('still opens with its key when the board has a secret link, and nothing else does', async () => {
        rooms[0].shareKey = 'k'.repeat(43);
        members.push({ roomId: SIMPLE, userId: 'viewer', role: 'VIEWER' }, { roomId: SIMPLE, userId: 'editor', role: 'EDITOR' });
        expect(await listed('stranger', `?key=${KEY}`)).toEqual([1]);
        expect((await link('stranger', 1, `?key=${KEY}`)).status).toBe(200);
        expect((await link('stranger', 2, `?key=${KEY}`)).status).toBe(404);
        expect((await list('stranger', `/rooms/${SIMPLE}/recordings`)).status).toBe(403);
        expect((await join('stranger', SIMPLE)).status).toBe(403);
        for (const who of ['viewer', 'editor']) {
            // Being on the board is not enough: the owner sends each recording to whom they want
            expect(await listed(who)).toEqual([]);
            expect(await listed(who, `?key=${KEY}`)).toEqual([1]);
            expect((await link(who, 1)).status).toBe(404);
            expect((await link(who, 1, `?key=${KEY}`)).status).toBe(200);
            expect((await link(who, 3, `?key=${KEY}`)).status).toBe(404);
            expect((await call(who, 'PUT', `/recordings/1/share?key=${KEY}`, { shared: false })).status).toBe(403);
            expect((await call(who, 'DELETE', `/recordings/1?key=${KEY}`)).status).toBeGreaterThanOrEqual(403);
            expect((await join(who, SIMPLE)).body).toMatchObject({ host: false });
        }
        expect(recordings).toHaveLength(3);
    });

    it('gives the key to the owner only, and never logs it', async () => {
        members.push({ roomId: SIMPLE, userId: 'member', role: 'CANDIDATE' });
        expect((await list('owner')).body.recordings.find(r => r.id === 1)!.key).toBe(KEY);
        expect((await call('owner', 'PUT', '/recordings/1/share', { shared: true })).body.recording.key).toBe(KEY);
        expect((await list('member')).text).not.toContain(KEY);
        db.roomCall.findMany.mockRejectedValueOnce(new Error('db down'));
        expect((await list('guest', `/rooms/${SIMPLE}/recordings?key=${KEY}`)).status).toBe(500);
        expect(logged).toContain('db down');
        expect(logged).not.toContain(KEY);
        for (const [args] of db.roomCall.findMany.mock.calls) expect(JSON.stringify(args)).not.toContain(KEY);
    });
});

describe('one recording', () => {
    beforeEach(() => {
        calls = [{ id: 'a', roomId: COMPANY, openRoomId: null, recordingsStarted: 2, recordedAt: ago(HOUR) }];
        recordings = [saved(1, 'a'), saved(2, 'a', { shared: true })];
        files.a = [file('file-1', ago(HOUR)), file('file-2', ago(HOUR))];
    });

    it('gives a fresh link to those who may watch', async () => {
        const link = (who: string, id: number | string) => call(who, 'GET', `/recordings/${id}/link`);
        expect((await link('int', 1)).body).toEqual({ url: 'https://stream.test/PRIVATE-link/file-1' });
        expect((await link('cand', 2)).body).toEqual({ url: 'https://stream.test/PRIVATE-link/file-2' });
        for (const [who, id] of [['cand', 1], ['stranger', 1], ['stranger', 2], ['int', 9], ['int', 'x']] as const) {
            const res = await link(who, id);
            expect(res).toMatchObject({ status: 404, body: { message: 'Recording not found' } });
        }
        files.a = [];
        expect((await link('int', 1)).status).toBe(404);
        stream.listRecordings.mockRejectedValue(timeout());
        expect((await link('int', 1)).status).toBe(502);
        expect(logged).not.toContain('PRIVATE-link');
    });

    it('is shared and unshared by a host only', async () => {
        const share = (who: string, id: number, shared: unknown) => call(who, 'PUT', `/recordings/${id}/share`, { shared });
        expect((await share('cand', 1, true)).status).toBe(404);
        expect((await share('cand', 2, false)).status).toBe(403);
        expect((await share('int', 1, 'yes')).status).toBe(400);
        expect((await share('int', 1, true)).body.recording).toMatchObject({ id: 1, title: 'Backend round', canManage: true, shared: true });
        expect((await call('cand', 'GET', '/recordings/1/link')).status).toBe(200);
        expect((await share('int', 1, false)).body.recording.shared).toBe(false);
        expect((await call('cand', 'GET', '/recordings/1/link')).status).toBe(404);
    });

    it('is deleted at Stream first, and is not waited for afterwards', async () => {
        const remove = (who: string, id: number) => call(who, 'DELETE', `/recordings/${id}`);
        expect((await remove('cand', 2)).status).toBe(403);
        expect((await remove('cand', 1)).status).toBe(404);
        stream.deleteRecording.mockRejectedValueOnce(timeout());
        expect((await remove('int', 1)).status).toBe(502);
        expect(recordings).toHaveLength(2);

        expect((await remove('int', 1)).body).toEqual({ success: true });
        expect(stream.deleteRecording).toHaveBeenLastCalledWith('quickdraw:a', { session: 'session', filename: 'file-1' });
        expect(calls[0].recordingsStarted).toBe(1);
        expect((await list('int')).body).toMatchObject({ recordings: [{ id: 2 }], processing: [] });

        // Already gone over there
        files.a = [];
        stream.deleteRecording.mockRejectedValueOnce(refusal(400));
        expect((await remove('int', 2)).status).toBe(200);
        expect(recordings).toEqual([]);
        expect(calls[0].recordingsStarted).toBe(0);
    });

    it('several files of one recording never bring the count below zero', async () => {
        calls[0].recordingsStarted = 1;
        await call('int', 'DELETE', '/recordings/1');
        await call('int', 'DELETE', '/recordings/2');
        expect(calls[0].recordingsStarted).toBe(0);
    });
});
