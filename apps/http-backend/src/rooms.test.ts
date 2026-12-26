import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    roomMember: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    chat: { deleteMany: vi.fn() },
    roomMessage: { deleteMany: vi.fn() },
    roomCall: { findMany: vi.fn(), updateMany: vi.fn() },
    callRecording: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn()
}));
const video = vi.hoisted(() => ({ isVideoReady: vi.fn(), listFiles: vi.fn(), deleteFile: vi.fn(), endCall: vi.fn() }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('./video.js', () => ({ MAX_CALL_MS: 4 * 3_600_000, CALL_TYPE: 'quickdraw', ...video }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({}) }));

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const board = { id: 7, slug: 'room-mabc123defgh', title: null, createdAt: new Date('2026-12-01T10:00:00Z'), lastOpenedAt: null };
let server: Server, base: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });

let order: string[];
beforeEach(() => {
    vi.resetAllMocks();
    order = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    video.isVideoReady.mockReturnValue(true);
    // The database, for one board of "me"
    const mine = ({ where }: any) => where.id === 7 && where.adminId === 'me' && where.interview === null;
    db.room.findFirst.mockImplementation(async (q: any) => (mine(q) ? { id: 7 } : null));
    db.room.updateMany.mockImplementation(async (q: any) => ({ count: mine(q) ? 1 : 0 }));
    db.room.findUnique.mockResolvedValue({ ...board, title: 'Payments' });
    db.roomMember.findMany.mockResolvedValue([]);
    db.roomCall.findMany.mockResolvedValue([]);
    db.callRecording.findMany.mockResolvedValue([]);
    db.callRecording.deleteMany.mockResolvedValue({ count: 1 });
    video.listFiles.mockResolvedValue([]);
    video.deleteFile.mockImplementation(async () => { order.push('file'); });
    video.endCall.mockImplementation(async () => { order.push('call'); });
    db.$transaction.mockImplementation(async (work: any) => {
        if (typeof work === 'function') return work({ callRecording: db.callRecording, roomCall: db.roomCall });
        order.push('rows');
    });
});

async function call(user: string, path: string, method = 'GET', body?: unknown) {
    const res = await fetch(base + path, { method, headers: { Authorization: user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}

it('lists only my own boards, without interviews, last used first', async () => {
    db.room.findMany.mockResolvedValue([
        { ...board, id: 9, title: 'Payments', lastOpenedAt: new Date('2026-12-20T10:00:00Z') }, { ...board, id: 8, slug: 'my-old-name' }, board
    ]);
    const { body } = await call('me', '/rooms');
    expect(body.boards.map((b: any) => [b.roomId, b.title])).toEqual([[9, 'Payments'], [8, 'my-old-name'], [7, null]]);
    expect(body.boards[0].lastOpenedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(body.more).toBe(false);
    expect(body.shared).toEqual([]);
    const query = db.room.findMany.mock.calls[0]![0];
    expect(query.where).toEqual({ adminId: 'me', interview: null, NOT: { visibility: 'PRIVATE', slug: { startsWith: 'practice-' } } });
    expect(query.orderBy).toEqual([{ lastOpenedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }]);
});

it('lists the boards others shared with me, and their role', async () => {
    db.room.findMany.mockResolvedValue([]);
    db.roomMember.findMany.mockResolvedValue([
        { role: 'EDITOR', createdAt: new Date(0), room: { id: 3, slug: 'room-mabc123defgh', title: 'Plan', admin: { name: 'Ann' } } },
        { role: 'VIEWER', createdAt: new Date(0), room: { id: 4, slug: 'old', title: null, admin: { name: null } } }
    ]);
    expect((await call('me', '/rooms')).body.shared).toEqual([
        { roomId: 3, title: 'Plan', ownerName: 'Ann', canEdit: true, joinedAt: new Date(0).toISOString() },
        { roomId: 4, title: 'old', ownerName: null, canEdit: false, joinedAt: new Date(0).toISOString() }
    ]);
    expect(db.roomMember.findMany.mock.calls[0]![0].where).toEqual({ userId: 'me', role: { in: ['EDITOR', 'VIEWER'] } });
});

it('needs a login', async () => {
    for (const [path, method] of [['/rooms', 'GET'], ['/rooms/7', 'PATCH'], ['/rooms/7', 'DELETE']] as const) {
        expect((await call('', path, method, method === 'PATCH' ? { title: 'x' } : undefined)).status).toBe(403);
    }
});

it('renames, and an empty name takes the name away', async () => {
    expect(await call('me', '/rooms/7', 'PATCH', { title: '  Payments ' })).toMatchObject({ status: 200, body: { board: { roomId: 7, title: 'Payments' } } });
    expect(db.room.updateMany.mock.calls[0]![0].data).toEqual({ title: 'Payments' });
    await call('me', '/rooms/7', 'PATCH', { title: '  ' });
    expect(db.room.updateMany.mock.calls[1]![0].data).toEqual({ title: null });
});

it.each([{}, { title: 5 }, { title: 'x'.repeat(81) }])('refuses the name %j', async (body) => {
    expect((await call('me', '/rooms/7', 'PATCH', body)).status).toBe(400);
    expect(db.room.updateMany).not.toHaveBeenCalled();
});

it.each(['/rooms/7', '/rooms/8', '/rooms/abc', '/rooms/0', '/rooms/99999999999'])('someone else cannot rename or delete %s', async (path) => {
    expect((await call('other', path, 'PATCH', { title: 'x' })).status).toBe(404);
    expect((await call('other', path, 'DELETE')).status).toBe(404);
    expect(order).toEqual([]);
});

it('deletes the call and its recordings before the board', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: 7, recordingsStarted: 2, recordedAt: ago(HOUR) }, { id: 'c0', openRoomId: null, recordingsStarted: 0, recordedAt: null }]);
    db.callRecording.findMany.mockResolvedValue([1, 2].map(id => ({ id, callId: 'c1', sessionId: 's', filename: `f${id}`, startedAt: ago(HOUR), endedAt: ago(HOUR / 2) })));
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(200);
    expect(order).toEqual(['call', 'file', 'file', 'rows']);
});

it('knows on the next try that the call still has to be ended', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: 7, recordingsStarted: 0, recordedAt: null }]);
    video.endCall.mockRejectedValueOnce(new Error('down'));
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(500);
    expect(db.roomCall.updateMany).toHaveBeenLastCalledWith({ where: { id: 'c1' }, data: { openRoomId: 7 } });
    expect(order).toEqual([]);
});

it('waits for a recording that is not finished, and changes nothing', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: 7, recordingsStarted: 1, recordedAt: ago(HOUR) }]);
    expect(await call('me', '/rooms/7', 'DELETE')).toMatchObject({ status: 409, body: { message: expect.stringContaining('not finished') } });
    expect(order).toEqual([]);
});

it('waits for the last file of a recording longer than two hours', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: 7, recordingsStarted: 1, recordedAt: ago(2.4 * HOUR) }]);
    db.callRecording.findMany.mockResolvedValue([{ id: 1, callId: 'c1', sessionId: 's', filename: 'f', startedAt: ago(2.4 * HOUR), endedAt: ago(0.4 * HOUR) }]);
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(409);
    expect(db.callRecording.deleteMany).not.toHaveBeenCalled();
});

it('does not wait for a file that never came', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: null, recordingsStarted: 1, recordedAt: ago(6 * HOUR) }]);
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(200);
    expect(order).toEqual(['rows']);
});

it('keeps the board when a file could not be deleted', async () => {
    db.roomCall.findMany.mockResolvedValue([{ id: 'c1', openRoomId: null, recordingsStarted: 1, recordedAt: ago(HOUR) }]);
    db.callRecording.findMany.mockResolvedValue([{ id: 1, callId: 'c1', sessionId: 's', filename: 'f', startedAt: ago(HOUR), endedAt: ago(HOUR / 2) }]);
    video.deleteFile.mockRejectedValue(new Error('down'));
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(500);
    expect(order).toEqual([]);
});

it('works without a video service, and tries again when someone draws at the same moment', async () => {
    video.isVideoReady.mockReturnValue(false);
    db.$transaction.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'P2003' }));
    expect((await call('me', '/rooms/7', 'DELETE')).status).toBe(200);
    expect(db.roomCall.findMany).not.toHaveBeenCalled();
    expect(db.$transaction).toHaveBeenCalledTimes(2);
});
