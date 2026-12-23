import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    chat: { findMany: vi.fn() },
    interview: { findUnique: async () => ({ aiEnabled: true }) }
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('livekit-server-sdk', async load => ({
    ...await load<object>(),
    RoomServiceClient: class { createRoom = async (options: object) => options; }
}));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }
}));

// '.ts' is needed: src/ also holds an old compiled index.js
let server: Server, base: string;
beforeAll(async () => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's'.repeat(32), LIVEKIT_URL: 'wss://test.invalid' });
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
            { id: 1, slug: 'open', visibility: 'LINK' },
            { id: 2, slug: 'secret', visibility: 'PRIVATE' }
        ].find(r => r.id === where.id || r.slug === where.slug);
        if (!row) return null;
        if (select.document) return { document: 'notes' };
        if (!select.members) return { visibility: row.visibility, track: null, problemId: null };
        return { ...row, adminId: 'owner', members: select.members.where.userId === 'cand' ? [{ role: 'CANDIDATE' }] : [] };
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

it.each([['cand', 2], ['owner', 2], ['stranger', 1]])('%s can use room %i', async (user, id) => {
    expect((await call(user, `/chats/${id}`)).body.messages).toHaveLength(1);
    expect((await call(user, `/document/${id}`)).body).toEqual({ document: 'notes' });
    expect((await call(user, `/document/${id}`, 'PUT', { document: 'x' })).body).toEqual({ success: true });
    const token = await voice(user, `interview-${id}`);
    expect(token.body.roomName).toBe(`interview-${id}`);
    const grant = JSON.parse(Buffer.from(token.body.token.split('.')[1], 'base64url').toString());
    expect(grant.video.room).toBe(`interview-${id}`);
});

it('voice by room name and by id lands in the same call', async () => {
    expect((await voice('u', 'interview-open')).body.roomName).toBe('interview-1');
    expect((await voice('u', 'interview-nope')).status).toBe(404);
    expect((await voice('u')).body.roomName).toBe('interview-u');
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
        where: { slug: 'secret', visibility: 'LINK' }, select: { id: true, slug: true }
    });
});

it('public lookup survives a database error', async () => {
    db.room.findFirst.mockRejectedValueOnce(new Error('db down'));
    expect((await call('', '/room/x')).status).toBe(500);
    db.room.findFirst.mockResolvedValue({ id: 1, slug: 'x' });
    expect((await call('', '/room/x')).status).toBe(200);
});
