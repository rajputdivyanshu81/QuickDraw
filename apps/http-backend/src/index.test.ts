import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    $queryRaw: vi.fn(),
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    chat: { findMany: vi.fn() },
    times: { startedAt: new Date() as Date | null, stageEndsAt: null, endedAt: null as Date | null },
    interview: { findUnique: async () => db.times }
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
// How the minutes are shared has tests of its own
vi.mock('./voice-minutes.js', async load => ({ ...await load<object>(), startVoiceCall: async () => ({ id: 'call', endsAt: new Date(Date.now() + 60_000) }), cancelVoiceCall: async () => {} }));
vi.mock('livekit-server-sdk', async load => ({
    ...await load<object>(),
    RoomServiceClient: class { createRoom = async () => {}; updateRoomMetadata = async () => {}; }
}));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }
}));

const roles: Record<string, string> = { cand: 'CANDIDATE', editor: 'EDITOR', viewer: 'VIEWER' };
let server: Server, base: string;
beforeAll(async () => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's'.repeat(32), LIVEKIT_URL: 'wss://test.invalid', STREAM_API_KEY: '', STREAM_API_SECRET: '' });
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });
beforeEach(() => {
    vi.clearAllMocks();
    db.chat.findMany.mockResolvedValue([{ id: 1, message: 'm' }]);
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        const row = [
            { id: 1, slug: 'open', visibility: 'LINK', shareKey: null },
            { id: 3, slug: 'shared', visibility: 'LINK', shareKey: 'k'.repeat(43) },
            { id: 2, slug: 'secret', visibility: 'PRIVATE' }
        ].find(r => r.id === where.id || r.slug === where.slug);
        if (!row) return null;
        if (select.document) return { document: 'notes' };
        const interview = row.visibility === 'PRIVATE' ? { aiEnabled: true, setup: null, ...db.times } : null;
        if (!select.members) return { visibility: row.visibility, track: interview && 'LLD', problemId: interview && 'parking-lot', interview };
        return { ...row, adminId: 'owner', members: roles[select.members.where.userId] ? [{ role: roles[select.members.where.userId] }] : [] };
    });
});

async function call(user: string, path: string, method = 'GET', body?: unknown) {
    const res = await fetch(base + path, {
        method,
        headers: { Authorization: user && `Bearer ${user}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() as any };
}
const voice = (user: string, roomName?: string) => call(user, '/api/livekit/token', 'POST', { roomName });

it('counts voice tokens for each person, not for each address', async () => {
    const asked = await Promise.all(Array.from({ length: 21 }, () => voice('talker', 'interview-1')));
    expect(asked.filter(r => r.status === 429)).toHaveLength(1);
    expect(asked.filter(r => r.status === 200)).toHaveLength(20);
    expect((await voice('owner', 'interview-1')).status).toBe(200);
});

it('says without a login that the server is awake, and apart from that if the database answers', async () => {
    db.$queryRaw.mockRejectedValue(new Error('away'));
    expect(await call('', '/health')).toEqual({ status: 200, body: { status: 'ok' } });
    expect(await call('', '/health/database')).toEqual({ status: 503, body: { status: 'down' } });
});

it('strangers are refused everything in a private room', async () => {
    expect((await call('stranger', '/chats/2')).status).toBe(403);
    expect((await call('stranger', '/chats/secret')).status).toBe(403);
    expect((await call('stranger', '/document/2')).status).toBe(403);
    expect((await call('stranger', '/document/2', 'PUT', { document: 'x' })).status).toBe(403);
    expect((await voice('stranger', 'interview-2')).status).toBe(403);
    expect((await voice('stranger', 'interview-secret')).status).toBe(403);
    expect((await voice('stranger', '2')).status).toBe(403);
    expect(db.room.update).not.toHaveBeenCalled();
    expect(db.chat.findMany).not.toHaveBeenCalled();
});

it.each([['cand', 2], ['owner', 2], ['stranger', 1], ['owner', 3], ['editor', 3]])('%s can use room %i', async (user, id) => {
    expect((await call(user, `/chats/${id}`)).body.messages).toHaveLength(1);
    expect((await call(user, `/document/${id}`)).body).toEqual({ document: 'notes' });
    expect((await call(user, `/document/${id}`, 'PUT', { document: 'x' })).body).toEqual({ success: true });
    const token = await voice(user, `interview-${id}`);
    expect(token.body.roomName).toBe(`interview-${id}`);
    const grant = JSON.parse(Buffer.from(token.body.token.split('.')[1], 'base64url').toString());
    expect(grant.video.room).toBe(`interview-${id}`);
});

it('someone who may only look reads everything and saves nothing', async () => {
    expect((await call('viewer', '/chats/3')).body.messages).toHaveLength(1);
    expect((await call('viewer', '/document/3')).body).toEqual({ document: 'notes' });
    expect((await call('viewer', '/document/3', 'PUT', { document: 'x' })).status).toBe(403);
    expect(db.room.update).not.toHaveBeenCalled();
});

it('the number or name of a board with a secret link opens nothing', async () => {
    for (const path of ['/chats/3', '/chats/shared', '/document/3']) expect((await call('stranger', path)).status).toBe(403);
    expect((await call('stranger', '/document/3', 'PUT', { document: 'x' })).status).toBe(403);
    expect((await voice('stranger', 'interview-3')).status).toBe(403);
    expect(db.chat.findMany).not.toHaveBeenCalled();
});

it.each([['waiting', null, null, ''], ['finished', new Date(0), new Date(Date.now() - 60_000), 'notes']])(
    'a candidate in a %s interview cannot change the notes or call the AI', async (_, startedAt, endedAt, seen) => {
        db.times = { startedAt, stageEndsAt: null, endedAt };
        try {
            expect((await call('cand', '/document/2')).body).toEqual({ document: seen });
            expect((await call('cand', '/document/2', 'PUT', { document: 'x' })).status).toBe(409);
            expect((await voice('cand', '2')).status).toBe(403);
            expect(db.room.update).not.toHaveBeenCalled();
            expect((await call('owner', '/document/2')).body).toEqual({ document: 'notes' });
            expect((await call('owner', '/document/2', 'PUT', { document: 'x' })).status).toBe(200);
        } finally {
            db.times = { startedAt: new Date(), stageEndsAt: null, endedAt: null };
        }
    });

it('the room is closed for a candidate 15 minutes after the end, and for nobody else', async () => {
    db.times = { startedAt: new Date(0), stageEndsAt: null, endedAt: new Date(Date.now() - 16 * 60_000) };
    try {
        for (const path of ['/chats/2', '/document/2']) {
            expect((await call('cand', path)).status).toBe(403);
            expect((await call('owner', path)).status).toBe(200);
        }
        expect((await voice('cand', '2')).status).toBe(403);
    } finally {
        db.times = { startedAt: new Date(), stageEndsAt: null, endedAt: null };
    }
});

it('voice by room name and by id lands in the same call', async () => {
    expect((await voice('u', 'interview-open')).body.roomName).toBe('interview-1');
    expect((await voice('u', 'interview-nope')).status).toBe(404);
    expect((await voice('u')).body.roomName).toBe('interview-u');
});

it('health answers anyone, from any site, without the database', async () => {
    const res = await fetch(base + '/health', { headers: { Origin: 'https://example.com' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(db.room.findUnique).not.toHaveBeenCalled();
});

it('missing rooms', async () => {
    expect((await call('u', '/chats/not-yet')).body).toEqual({ messages: [] });
    expect((await call('u', '/document/999')).status).toBe(404);
});

it('needs a login, and valid notes', async () => {
    expect((await call('', '/document/1')).status).toBe(403);
    expect((await call('u', '/document/1', 'PUT', {})).status).toBe(400);
});

it('public lookup only covers link rooms and never asks for notes', async () => {
    db.room.findFirst.mockResolvedValue(null);
    await call('', '/room/secret');
    expect(db.room.findFirst).toHaveBeenCalledWith({
        where: { slug: 'secret', visibility: 'LINK', shareKey: null }, select: { id: true, slug: true }
    });
});

it('public lookup survives a database error', async () => {
    db.room.findFirst.mockRejectedValueOnce(new Error('db down'));
    expect((await call('', '/room/x')).status).toBe(500);
    db.room.findFirst.mockResolvedValue({ id: 1, slug: 'x' });
    expect((await call('', '/room/x')).status).toBe(200);
});

it('hands out the whole board one page at a time', async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, message: 'm' }));
    db.chat.findMany.mockResolvedValueOnce(page).mockResolvedValueOnce([{ id: 1001, message: 'new' }]);

    expect((await call('u', '/chats/1')).body.nextCursor).toBe(1000);
    const second = await call('u', '/chats/1?after=1000');
    expect(second.body).toEqual({ messages: [{ id: 1001, message: 'new' }], nextCursor: null, hasPictureStore: false });
    expect(db.chat.findMany.mock.calls[1]![0].where).toEqual({ roomId: 1, id: { gt: 1000 } });
});

it('does not report a failed page as the end of the board', async () => {
    db.chat.findMany.mockRejectedValueOnce(new Error('db down'));
    expect((await call('u', '/chats/1')).status).toBe(500);
    for (const after of ['x', '-1', '1.5', '99999999999']) {
        expect((await call('u', `/chats/1?after=${after}`)).status).toBe(400);
    }
});

it('puts class diagrams and arrows on slides', async () => {
    const res = await fetch(base + '/generate-ppt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: 'u' },
        body: JSON.stringify({ slides: [{ width: 800, height: 450, bgColor: '#ffffff', elements: [
            { type: 'rect', x: 10, y: 10, width: 180, height: 80, color: 'black' },
            { type: 'label', text: 'ParkingLot', x: 18, y: 15, width: 164, height: 18, fontSize: 13, bold: true, italic: false, align: 'center', color: 'black' },
            { type: 'path', points: [{ x: 190, y: 50 }, { x: 300, y: 50 }], closed: false, fill: 'none', dashed: true, color: 'black' },
            { type: 'path', points: [{ x: 320, y: 50 }, { x: 300, y: 43 }, { x: 300, y: 57 }], closed: true, fill: 'background', dashed: false, color: 'black' },
            { type: 'arrow', startX: 100, startY: 200, endX: 50, endY: 150, color: '#ef4444' }
        ] }] })
    });
    expect(res.status).toBe(200);
    // Files in the .pptx are stored uncompressed, so the slide can be read directly
    const slide = Buffer.from(await res.arrayBuffer()).toString('utf8');
    expect(slide).toContain('ParkingLot');
    expect(slide.match(/<a:custGeom>/g)).toHaveLength(2);
    expect(slide.match(/<a:close \/>/g)).toHaveLength(1);
    expect(slide).toContain('prstDash val="dash"');
    expect(slide).toContain('tailEnd type="triangle"');
    expect(slide).not.toContain('NaN');
});

it('makes slides only for people who are logged in, and not without end', async () => {
    expect((await call('', '/generate-ppt', 'POST', { slides: [] })).status).toBe(403);
    for (let i = 0; i < 10; i++) expect((await call('many-slides', '/generate-ppt', 'POST', {})).status).toBe(400);
    expect((await call('many-slides', '/generate-ppt', 'POST', {})).status).toBe(429);
});

it('says the server is not ready, not that the login is wrong, when the database is down', async () => {
    const ask = (user: string) => fetch(`${base}/document/1`, { headers: { authorization: user } });
    db.user.upsert.mockRejectedValueOnce(new Error('Invalid prisma invocation: secret-host'));
    const down = await ask('waking-user');
    expect(down.status).toBe(503);
    expect(await down.text()).not.toContain('secret-host');
    expect((await ask('waking-user')).status).not.toBe(503);

    const wrong = await ask('');
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toEqual({ message: 'Unauthorized' });
});
