import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn() },
    room: { findUnique: vi.fn() },
    interview: { findUnique: vi.fn() }
}));
const livekit = vi.hoisted(() => ({ createRoom: vi.fn(), updateRoomMetadata: vi.fn(), deleteRoom: vi.fn(), getParticipant: vi.fn(), removeParticipant: vi.fn() }));
const minutes = vi.hoisted(() => ({ startVoiceCall: vi.fn(), cancelVoiceCall: vi.fn(), noteVoiceCall: vi.fn() }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => ({ sub: t }) }));
// How the minutes are shared is tested in voice-minutes.test.ts
vi.mock('./voice-minutes.js', async load => ({ ...await load<object>(), ...minutes }));
vi.mock('livekit-server-sdk', async load => ({
    ...await load<object>(),
    RoomServiceClient: class { constructor() { return livekit; } }
}));

let server: Server, base: string;
let ai: typeof import('./ai-interviewer.js');
let notFound: Error, down: Error;
let room: { adminId: string; track: string | null; problemId: string | null; visibility: string; interview: { setup: unknown } | null };
/** What the database says about the interview. Each look takes the next one, and the last one stays. null: there is no row. */
let looks: ({ aiEnabled?: boolean; startedAt?: Date | null; stageEndsAt?: Date | null; endedAt?: Date | null } | null)[];
const ENDS = new Date(Date.now() + 90 * 60_000), AT_THE_END = ENDS.toISOString();
/** About how long is left until then. */
const aboutThat = (ms: unknown) => typeof ms === 'number' && ms > 80 * 60_000 && ms <= 90 * 60_000;

beforeAll(async () => {
    Object.assign(process.env, {
        CLERK_SECRET_KEY: 'x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's'.repeat(32), LIVEKIT_URL: 'wss://test.invalid',
        STREAM_API_KEY: '', STREAM_API_SECRET: ''
    });
    const { app } = await import('./index.ts');
    ai = await import('./ai-interviewer.js');
    const { ServerError } = await import('livekit-server-sdk');
    notFound = new ServerError('not found', 'no such room', 404, 'not_found');
    down = new ServerError('down', 'down', 503, 'unavailable');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(() => { server.close(); });
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
    room = { adminId: 'owner', track: 'LLD', problemId: 'parking-lot', visibility: 'LINK', interview: null };
    looks = [{}];
    db.room.findUnique.mockImplementation(async ({ select }: any) => {
        if (!select.members) return room;
        const role = { cand: 'CANDIDATE', boss: 'INTERVIEWER', viewer: 'VIEWER' }[select.members.where.userId as string];
        return { id: 7, adminId: 'owner', visibility: room.visibility, shareKey: 'x', members: role ? [{ role }] : [] };
    });
    db.interview.findUnique.mockImplementation(async () => {
        const look = looks.length > 1 ? looks.shift()! : looks[0]!;
        return look && { aiEnabled: true, startedAt: new Date(), stageEndsAt: null, endedAt: null, ...look };
    });
    livekit.createRoom.mockImplementation(async (options: object) => options);
    minutes.startVoiceCall.mockResolvedValue({ id: 'call-1', endsAt: ENDS });
    minutes.noteVoiceCall.mockResolvedValue({ roomId: 7, endsAt: ENDS });
});

async function post(path: string, user: string, body: object) {
    const res = await fetch(`${base}/api/livekit${path}`, {
        method: 'POST', headers: { Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() as any };
}
async function voice(user = 'owner', extra: object = {}) {
    const { status, body } = await post('/token', user, { roomName: 'interview-7', ...extra });
    const claims = body.token && JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString());
    return { status, body, claims, metadata: claims?.metadata && JSON.parse(claims.metadata) };
}
/** An interview, with what the database says about it. */
const company = (...rows: typeof looks) => {
    Object.assign(room, { visibility: 'PRIVATE', interview: { setup: { roundMinutes: 45 } } });
    looks = rows.length ? rows : [{}];
};

describe('a ticket for the voice', () => {
    it.each([null, 'HLD'])('solo room with track %s: the agent is told only when the call ends', async track => {
        room.track = track;
        const { status, body, claims, metadata } = await voice();
        expect(status).toBe(200);
        expect(metadata).toEqual({ endsAt: AT_THE_END });
        expect(claims).toMatchObject({ sub: 'User-owner', video: { roomJoin: true, room: 'interview-7', canPublish: true, canSubscribe: true } });
        expect(body).toMatchObject({ roomName: 'interview-7', url: 'wss://test.invalid', call: { id: 'call-1' } });
        expect(body.call.msLeft).toSatisfy(aboutThat);
        expect(minutes.startVoiceCall).toHaveBeenCalledExactlyOnceWith({ userId: 'owner', roomId: 7, interview: null });
        expect(livekit.createRoom).not.toHaveBeenCalled();
    });

    it('is only good for joining, and not for hours', async () => {
        const { claims } = await voice();
        expect(claims.exp - Date.now() / 1000).toBeGreaterThan(280);
        expect(claims.exp - Date.now() / 1000).toBeLessThan(301);
    });

    it('solo LLD: track and problem come from the database, whatever the browser says', async () => {
        const { metadata, claims } = await voice('owner', { track: 'HLD', problemId: 'evil', metadata: '{}', private: false, endsAt: '2099-01-01' });
        expect(metadata).toEqual({ track: 'LLD', problemId: 'parking-lot', private: false, role: 'OWNER', endsAt: AT_THE_END });
        expect(claims.video).not.toHaveProperty('canUpdateOwnMetadata');
    });

    it('solo voice still works after a review has created an Interview row', async () => {
        looks = [{ aiEnabled: false, startedAt: null }];
        expect((await voice()).status).toBe(200);
    });

    it('a call without a room is counted too', async () => {
        const { body } = await voice('owner', { roomName: undefined });
        expect(body.roomName).toBe('interview-owner');
        expect(minutes.startVoiceCall).toHaveBeenCalledWith({ userId: 'owner', roomId: null, interview: null });
    });

    it('somebody who may only look gets none', async () => {
        expect(await voice('viewer')).toMatchObject({ status: 403, body: { message: expect.stringContaining('only look') } });
        expect(minutes.startVoiceCall).not.toHaveBeenCalled();
    });

    it.each([
        ['with the AI off', { aiEnabled: false }, 'The AI interviewer is off for this interview'],
        ['without an interview row, like practice of a DSA problem', null, 'The AI interviewer is off for this interview'],
        ['that has not started', { startedAt: null }, 'The AI interviewer comes when the interview has started'],
        ['that is finished', { endedAt: new Date() }, 'This interview is finished, so the AI interviewer has left'],
        ['that nobody finished for two days', { startedAt: new Date(Date.now() - 48 * 3_600_000) }, 'This interview is finished, so the AI interviewer has left']
    ])('interview %s: nobody gets one, and it costs nothing', async (_, look, message) => {
        company(look);
        for (const user of ['owner', 'boss', 'cand']) expect(await voice(user)).toMatchObject({ status: 403, body: { message } });
        expect(livekit.createRoom).not.toHaveBeenCalled();
        expect(minutes.startVoiceCall).not.toHaveBeenCalled();
    });

    it('interview with the AI on: allowed, and the room carries the permission', async () => {
        company();
        room.track = 'HLD';
        const { status, metadata } = await voice('cand');
        expect(status).toBe(200);
        expect(metadata).toEqual({ track: 'HLD', problemId: 'parking-lot', private: true, role: 'CANDIDATE', endsAt: AT_THE_END });
        expect(minutes.startVoiceCall).toHaveBeenCalledWith({ userId: 'cand', roomId: 7, interview: { adminId: 'owner', roundMinutes: 45 } });
        // LiveKit waits two minutes for somebody who reloads the page
        expect(livekit.createRoom).toHaveBeenCalledWith({ name: 'interview-7', metadata: '{"aiEnabled":true}', departureTimeout: 120 });
        expect(livekit.updateRoomMetadata).not.toHaveBeenCalled();
    });

    it('gives permission to a call that is already open', async () => {
        company();
        livekit.createRoom.mockResolvedValue({ metadata: '' });
        await voice('cand');
        expect(livekit.updateRoomMetadata).toHaveBeenCalledWith('interview-7', '{"aiEnabled":true}');
    });

    it.each([['turned off', { aiEnabled: false }], ['finished', { endedAt: new Date() }]])('%s while the token is being made: call closed, no token, no minutes', async (_, then) => {
        company({}, then);
        const { status, body } = await voice('cand');
        expect(status).toBe(403);
        expect(body.token).toBeUndefined();
        expect(livekit.deleteRoom).toHaveBeenCalledWith('interview-7');
        expect(minutes.cancelVoiceCall).toHaveBeenCalledExactlyOnceWith('call-1');
    });

    it('no token if LiveKit cannot record the permission, and the minutes are given back', async () => {
        company();
        livekit.createRoom.mockRejectedValue(new Error('down'));
        const { status, body } = await voice('cand');
        expect(status).toBe(500);
        expect(body).toEqual({ message: 'Something went wrong' });
        expect(minutes.cancelVoiceCall).toHaveBeenCalledExactlyOnceWith('call-1');
    });

    it.each([['person', 'You have used your 45 minutes'], ['day', 'minutes of today are used up'], ['month', 'minutes of this month are used up']])('no minutes (%s): says so, and when new ones come', async (limit, message) => {
        company();
        minutes.startVoiceCall.mockResolvedValue({ limit, again: new Date('2027-03-02T00:00:00Z') });
        expect(await voice('cand')).toMatchObject({ status: 429, body: { message: expect.stringContaining(message), again: '2027-03-02T00:00:00.000Z' } });
        expect(livekit.createRoom).not.toHaveBeenCalled();
    });

    it.each([[7], [null], ['x'.repeat(301)], [{ id: 7 }]])('refuses %j as a name', async roomName => {
        expect((await voice('owner', { roomName })).status).toBe(400);
    });
});

describe('a sign of life', () => {
    const alive = (body: object = {}, user = 'cand') => post('/calls/call-1/alive', user, body);

    it('says until when the call goes on', async () => {
        const { status, body } = await alive();
        expect(status).toBe(200);
        expect(body.msLeft).toSatisfy(aboutThat);
        expect(minutes.noteVoiceCall).toHaveBeenCalledExactlyOnceWith('call-1', 'cand', false);
    });

    it('says that a call is over, or belongs to somebody else', async () => {
        minutes.noteVoiceCall.mockResolvedValue(null);
        expect((await alive()).body).toEqual({ msLeft: null });
        expect(livekit.deleteRoom).not.toHaveBeenCalled();
    });

    it('the last one leaves the call of the others open', async () => {
        company();
        expect((await alive({ left: true })).body).toEqual({ msLeft: null });
        expect(minutes.noteVoiceCall).toHaveBeenCalledExactlyOnceWith('call-1', 'cand', true);
        expect(livekit.deleteRoom).not.toHaveBeenCalled();
    });

    it.each([['finished', { endedAt: new Date() }, true], ['finished', { endedAt: new Date() }, false], ['with the AI turned off', { aiEnabled: false }, false]])(
        'interview %s: the first browser that comes ends the call for everybody', async (_, look, left) => {
            company(look);
            expect((await alive({ left })).body).toEqual({ msLeft: null });
            expect(livekit.deleteRoom).toHaveBeenCalledExactlyOnceWith('interview-7');
            expect(minutes.noteVoiceCall).toHaveBeenLastCalledWith('call-1', 'cand', true);
        });

    it('leaving still works while LiveKit does not answer', async () => {
        company({ endedAt: new Date() });
        livekit.deleteRoom.mockRejectedValue(down);
        expect(await alive({ left: true })).toEqual({ status: 200, body: { msLeft: null } });
    });

    it('practice is never closed by the rules for interviews', async () => {
        looks = [null];
        expect((await alive()).body.msLeft).not.toBeNull();
        minutes.noteVoiceCall.mockResolvedValue({ roomId: null, endsAt: ENDS });
        expect((await alive()).body.msLeft).not.toBeNull();
        expect(livekit.deleteRoom).not.toHaveBeenCalled();
    });

    it('refuses anything else', async () => {
        expect((await alive({ left: 'yes' })).status).toBe(400);
        expect(minutes.noteVoiceCall).not.toHaveBeenCalled();
    });
});

describe('LiveKit', () => {
    it('stopAiInterviewer closes the call, accepts that none is open, and reports other failures', async () => {
        await ai.stopAiInterviewer(7);
        expect(livekit.deleteRoom).toHaveBeenCalledWith('interview-7');
        livekit.deleteRoom.mockRejectedValueOnce(notFound);
        await expect(ai.stopAiInterviewer(7)).resolves.toBeUndefined();
        livekit.deleteRoom.mockRejectedValueOnce(down);
        await expect(ai.stopAiInterviewer(7)).rejects.toThrow('down');
    });

    it('knows who is in a call, and does not guess', async () => {
        expect(await ai.isInVoice('u', 7)).toBe(true);
        expect(livekit.getParticipant).toHaveBeenLastCalledWith('interview-7', 'User-u');
        livekit.getParticipant.mockRejectedValueOnce(notFound);
        expect(await ai.isInVoice('u', null)).toBe(false);
        expect(livekit.getParticipant).toHaveBeenLastCalledWith('interview-u', 'User-u');
        livekit.getParticipant.mockRejectedValueOnce(down);
        await expect(ai.isInVoice('u', 7)).rejects.toThrow('down');
    });

    it('takes out one person, also when they are gone already', async () => {
        livekit.removeParticipant.mockRejectedValueOnce(notFound);
        await ai.takeOutOfVoice('u', 7);
        expect(livekit.removeParticipant).toHaveBeenCalledExactlyOnceWith('interview-7', 'User-u');
        livekit.removeParticipant.mockRejectedValueOnce(down);
        await expect(ai.takeOutOfVoice('u', 7)).rejects.toThrow('down');
    });
});
