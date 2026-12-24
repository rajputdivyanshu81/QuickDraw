import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn() },
    interview: { findUnique: vi.fn() }
}));
const livekit = vi.hoisted(() => ({ createRoom: vi.fn(), updateRoomMetadata: vi.fn(), deleteRoom: vi.fn() }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => ({ sub: t }) }));
vi.mock('livekit-server-sdk', async load => ({
    ...await load<object>(),
    RoomServiceClient: class { constructor() { return livekit; } }
}));

let server: Server, base: string;
let stopAiInterviewer: typeof import('./ai-interviewer.js').stopAiInterviewer;
let room: { track: string | null; problemId: string | null; visibility: string };
/** Each check of aiEnabled takes the next value. null means there is no Interview row. */
let enabled: (boolean | null)[];

beforeAll(async () => {
    Object.assign(process.env, {
        CLERK_SECRET_KEY: 'x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's'.repeat(32), LIVEKIT_URL: 'wss://test.invalid',
        STREAM_API_KEY: '', STREAM_API_SECRET: ''
    });
    const { app } = await import('./index.ts');
    ({ stopAiInterviewer } = await import('./ai-interviewer.js'));
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
    room = { track: 'LLD', problemId: 'parking-lot', visibility: 'LINK' };
    enabled = [];
    db.room.findUnique.mockImplementation(async ({ select }: any) => select.members
        ? { id: 7, adminId: 'owner', visibility: room.visibility, members: select.members.where.userId === 'cand' ? [{ role: 'CANDIDATE' }] : [] }
        : room);
    db.interview.findUnique.mockImplementation(async ({ select }: any) => {
        if (select.startedAt) return { startedAt: new Date(), stageEndsAt: null, endedAt: null };
        const value = enabled.length > 1 ? enabled.shift()! : enabled[0] ?? null;
        return value === null ? null : { aiEnabled: value };
    });
    livekit.createRoom.mockImplementation(async (options: object) => options);
});

async function voice(user = 'owner', extra: object = {}) {
    const res = await fetch(`${base}/api/livekit/token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomName: 'interview-7', ...extra })
    });
    const body = await res.json() as any;
    const claims = body.token && JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString());
    return { status: res.status, body, claims, metadata: claims?.metadata && JSON.parse(claims.metadata) };
}

it.each([null, 'HLD'])('solo room with track %s gets the same token as before', async track => {
    room.track = track;
    const { status, claims } = await voice();
    expect(status).toBe(200);
    expect(claims).not.toHaveProperty('metadata');
    expect(claims.video).toEqual({ roomJoin: true, room: 'interview-7', canPublish: true, canSubscribe: true });
    expect(livekit.createRoom).not.toHaveBeenCalled();
});

it('solo LLD: track and problem come from the database, whatever the browser says', async () => {
    const { metadata, claims } = await voice('owner', { track: 'HLD', problemId: 'evil', metadata: '{}', private: false });
    expect(metadata).toEqual({ track: 'LLD', problemId: 'parking-lot', private: false, role: 'OWNER' });
    expect(claims.video).not.toHaveProperty('canUpdateOwnMetadata');
});

it('solo voice still works after a review has created an Interview row', async () => {
    enabled = [false];
    expect((await voice()).status).toBe(200);
});

it.each([['the AI off', false], ['no interview row', null]])('company interview with %s: refused', async (_, value) => {
    room.visibility = 'PRIVATE';
    enabled = [value];
    for (const user of ['owner', 'cand']) {
        const { status, body } = await voice(user);
        expect(status).toBe(403);
        expect(body).toEqual({ message: 'The AI interviewer is off for this interview' });
    }
    expect(livekit.createRoom).not.toHaveBeenCalled();
});

it('company interview with the AI on: allowed, and the room carries the permission', async () => {
    Object.assign(room, { visibility: 'PRIVATE', track: 'HLD' });
    enabled = [true];
    const { status, metadata } = await voice('cand');
    expect(status).toBe(200);
    expect(metadata).toEqual({ track: 'HLD', problemId: 'parking-lot', private: true, role: 'CANDIDATE' });
    expect(livekit.createRoom).toHaveBeenCalledWith({ name: 'interview-7', metadata: '{"aiEnabled":true}' });
    expect(livekit.updateRoomMetadata).not.toHaveBeenCalled();
});

it('gives permission to a call that is already open', async () => {
    room.visibility = 'PRIVATE';
    enabled = [true];
    livekit.createRoom.mockResolvedValue({ metadata: '' });
    await voice('cand');
    expect(livekit.updateRoomMetadata).toHaveBeenCalledWith('interview-7', '{"aiEnabled":true}');
});

it('turned off while the token is being made: call closed, no token', async () => {
    room.visibility = 'PRIVATE';
    enabled = [true, false];
    const { status, body } = await voice('cand');
    expect(status).toBe(403);
    expect(body.token).toBeUndefined();
    expect(livekit.deleteRoom).toHaveBeenCalledWith('interview-7');
});

it('no token if LiveKit cannot record the permission', async () => {
    room.visibility = 'PRIVATE';
    enabled = [true];
    livekit.createRoom.mockRejectedValue(new Error('down'));
    const { status, body } = await voice('cand');
    expect(status).toBe(500);
    expect(body.token).toBeUndefined();
});

it('stopAiInterviewer closes the call, accepts that none is open, and reports other failures', async () => {
    const { ServerError } = await import('livekit-server-sdk');
    await stopAiInterviewer(7);
    expect(livekit.deleteRoom).toHaveBeenCalledWith('interview-7');
    livekit.deleteRoom.mockRejectedValueOnce(new ServerError('not found', 'no such room', 404, 'not_found'));
    await expect(stopAiInterviewer(7)).resolves.toBeUndefined();
    livekit.deleteRoom.mockRejectedValueOnce(new ServerError('down', 'down', 503, 'unavailable'));
    await expect(stopAiInterviewer(7)).rejects.toThrow('down');
});
