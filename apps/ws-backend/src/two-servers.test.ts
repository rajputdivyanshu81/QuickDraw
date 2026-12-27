import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';

/**
 * Two drawing servers in one process, with one database. They only meet in Redis, which is pretended here.
 * With REDIS_TEST_URL the same tests use a real one.
 */
const hub = vi.hoisted(() => ({ clients: new Set<any>(), up: true, sent: [] as any[] }));
vi.mock('ioredis', async original => {
    if (process.env.REDIS_TEST_URL) return original();
    const { EventEmitter } = await import('node:events');
    class Redis extends EventEmitter {
        status = 'connecting';
        channels = new Set<string>();
        constructor() {
            super();
            hub.clients.add(this);
            setImmediate(() => { if (hub.up) this.connected(); });
        }
        connected() { this.status = 'ready'; this.emit('ready'); }
        lost() { this.status = 'reconnecting'; this.channels.clear(); this.emit('close'); }
        private async answer() { if (this.status !== 'ready') throw new Error('not connected'); }
        async subscribe(...names: string[]) { await this.answer(); names.forEach(n => this.channels.add(n)); }
        async unsubscribe(...names: string[]) { await this.answer(); names.forEach(n => this.channels.delete(n)); }
        async publish(channel: string, text: string) {
            await this.answer();
            hub.sent.push({ channel, ...JSON.parse(text) });
            for (const c of hub.clients) if (c.channels.has(channel)) setImmediate(() => c.emit('message', channel, text));
        }
        async ping() { await this.answer(); }
        async quit() { await this.answer(); }
        disconnect(again?: boolean) {
            if (!again) return void hub.clients.delete(this);
            this.lost();
            setImmediate(() => { if (hub.up) this.connected(); });
        }
    }
    return { Redis };
});

const db = vi.hoisted(() => {
    const now = new Date();
    const data = { rooms: [] as any[], chats: [] as any[], code: new Map<number, any>(), interview: null as any, deleted: new Set<string>(), history: [] as unknown[] };
    const withMembers = (r: any, ids: string[]) => ({ ...r, interview: data.interview?.roomId === r.id ? data.interview : null, members: r.members.filter((m: any) => ids.includes(m.userId)) });
    const away = { on: false };
    const check = () => { if (away.on) throw Object.assign(new Error('away'), { code: 'P1001' }); };
    const matches = (c: any, where: any) => c.roomId === where.roomId && where.OR.some((o: any) => o.shapeId ? c.shapeId === o.shapeId : c.shapeId === null);
    const client = {
        user: {
            upsert: async ({ where }: any) => {
                if (data.deleted.has(where.id)) throw Object.assign(new Error('taken'), { code: 'P2002' });
                return { id: where.id, name: where.id };
            },
            findUnique: async ({ where }: any) => ({ password: data.deleted.has(where.id) ? 'deleted-account' : '' }),
            findMany: async () => []
        },
        room: {
            findUnique: async ({ where, select }: any) => {
                const r = data.rooms.find(r => (where.id ? r.id === where.id : r.slug === where.slug));
                return r ? withMembers(r, [select.members?.where.userId]) : null;
            },
            findMany: async ({ where, select }: any) => data.rooms.filter(r => where.id.in.includes(r.id)).map(r => withMembers(r, select.members?.where.userId.in ?? [])),
            updateMany: async () => ({ count: 1 })
        },
        chat: {
            create: async ({ data: row }: any) => { check(); const saved = { id: data.chats.length + 1, ...row }; data.chats.push(saved); return saved; },
            findFirst: async ({ where }: any) => { check(); return data.chats.find(c => matches(c, where)) ?? null; },
            findUnique: async ({ where }: any) => data.chats.find(c => c.id === where.id) ?? null,
            update: async ({ where, data: d }: any) => Object.assign(data.chats.find(c => c.id === where.id), d),
            deleteMany: async ({ where }: any) => {
                const before = data.chats.length;
                data.chats = data.chats.filter(c => !matches(c, where));
                return { count: before - data.chats.length };
            }
        },
        roomMessage: { create: async () => ({ id: 1 }) },
        interview: {
            findUnique: async () => data.interview,
            update: async ({ data: d }: any) => Object.assign(data.interview, d)
        },
        codeDocument: {
            findUnique: async ({ where }: any) => data.code.get(where.roomId) ?? null,
            create: async ({ data: d }: any) => {
                if (data.code.has(d.roomId)) throw Object.assign(new Error('taken'), { code: 'P2002' });
                data.code.set(d.roomId, d);
            },
            updateMany: async ({ where, data: d }: any) => {
                const row = data.code.get(where.roomId);
                if (row?.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
                Object.assign(row, d);
                return { count: 1 };
            }
        },
        $queryRaw: async () => [],
        $executeRaw: async () => 0,
        $transaction: async (work: (tx: unknown) => unknown): Promise<unknown> => work(client)
    };
    return { data, client, now, away };
});
vi.mock('@repo/db/client', () => ({ prismaClient: db.client }));
vi.mock('./board-history', () => ({ createBoardHistory: () => ({ add: (...event: unknown[]) => { db.data.history.push(event); }, lost: 0, stop: async () => {} }) }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => ({ sub: t, name: t }),
    createClerkClient: () => ({ users: { getUser: async () => ({ fullName: null, username: null }) } })
}));

process.env.REDIS_URL = process.env.REDIS_TEST_URL ?? 'redis://pretended';
// Windows and Linux hand out and reserve ports from 32768 on. The other test files use 20000 to 29000.
const first = 29000 + Math.floor(Math.random() * 1800) * 2;
type Server = typeof import('./index');
async function start(port: number): Promise<Server> {
    vi.resetModules();
    process.env.PORT = String(port);
    return import('./index');
}
const servers = [await start(first), await start(first + 1)] as const;

const pause = (ms = 60) => new Promise(r => setTimeout(r, ms));
const until = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 10 });
const open: WebSocket[] = [];

interface Client { got: any[]; ws: WebSocket; closedWith?: number; send(m: unknown): void; last(type: string): any }
/** Opens a window on a server and joins the room. */
async function join(server: number, user: string, roomId = '1'): Promise<Client> {
    const ws = new WebSocket(`ws://localhost:${first + server}?token=${user}`);
    open.push(ws);
    const got: any[] = [];
    const client: Client = { got, ws, send: m => ws.send(JSON.stringify(m)), last: type => got.filter(m => m.type === type).at(-1) };
    ws.on('message', d => got.push(JSON.parse(d.toString())));
    ws.on('close', code => { client.closedWith = code; });
    await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad); });
    client.send({ type: 'join_room', roomId });
    await until(() => expect(client.last('room_access') ?? client.last('room_denied')).toBeDefined());
    return client;
}
const shape = (id: string, more = {}) => ({ id, type: 'rect', ...more });
const draw = (id: string, more = {}) => ({ type: 'chat', roomId: '1', message: JSON.stringify({ shape: shape(id, more) }) });

beforeEach(async () => {
    hub.sent.length = 0;
    Object.assign(db.data, {
        rooms: [
            { id: 1, slug: 'open', adminId: 'owner', visibility: 'LINK', shareKey: null, members: [] },
            { id: 2, slug: 'secret', adminId: 'owner', visibility: 'PRIVATE', shareKey: null, members: [{ userId: 'cand', role: 'CANDIDATE' }] },
            // A server keeps shared code a little longer than its people, and what it did in a room, so some tests have their own room
            ...[11, 12, 13, 14, 15, 16].map(id => ({ id, slug: `code-${id}`, adminId: 'owner', visibility: 'LINK', shareKey: null, members: [] }))
        ],
        chats: [], interview: null
    });
    db.data.code.clear();
    db.data.deleted.clear();
    db.away.on = false;
});
afterEach(async () => { open.splice(0).forEach(w => w.terminate()); await pause(120); });
afterAll(async () => { await Promise.all(servers.map(s => s.shutdown())); });

describe('one room on two servers', () => {
    it('a drawing, a change and a deletion reach the other server once', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend', 'open');
        a.send(draw('s1'));
        await until(() => expect(b.last('chat')).toMatchObject({ roomId: 'open' }));
        b.send({ type: 'update_shape', roomId: 'open', shape: shape('s1', { x: 5 }) });
        await until(() => expect(a.last('update_shape')?.shape).toMatchObject({ id: 's1', x: 5 }));
        a.send({ type: 'delete_shape', roomId: '1', shapeId: 's1' });
        await until(() => expect(b.last('delete_shape')?.shapeId).toBe('s1'));
        await pause();
        for (const c of [a, b]) for (const type of ['chat', 'update_shape', 'delete_shape']) expect(c.got.filter(m => m.type === type)).toHaveLength(1);
        expect(db.data.chats).toEqual([]);
    });

    it('after the database was away, the newer of two changes stays, whichever server saves first', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        a.send(draw('s1', { x: 0 }));
        await until(() => expect(b.last('chat')).toBeDefined());
        db.away.on = true;
        // Tried at 0, 0.2 and 0.6 seconds, and then not before 1.1
        a.send({ type: 'update_shape', roomId: '1', shape: shape('s1', { x: 1 }), n: 1 });
        await pause(750);
        b.send({ type: 'update_shape', roomId: '1', shape: shape('s1', { x: 2 }), n: 1 });
        await pause(50);
        db.away.on = false; // the newer one is next
        await until(() => { expect(a.last('saved')).toBeDefined(); expect(b.last('saved')).toBeDefined(); });
        await pause();
        expect(JSON.parse(db.data.chats[0].message).shape.x).toBe(2);
        for (const c of [a, b]) expect(c.got.filter(m => m.type === 'update_shape').map(m => m.shape.x)).toEqual([2]);
    });

    it('a big picture does not go through Redis, and still arrives', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        const picture = 'x'.repeat(600_000);
        a.send(draw('pic', { data: picture }));
        await until(() => expect(JSON.parse(b.last('chat')?.message).shape.data).toHaveLength(600_000));
        a.send({ type: 'update_shape', roomId: '1', shape: shape('pic', { data: picture, x: 9 }) });
        await until(() => expect(b.last('update_shape')?.shape.x).toBe(9));
        if (!process.env.REDIS_TEST_URL) expect(Math.max(...hub.sent.map(m => JSON.stringify(m).length))).toBeLessThan(10_000);
    });

    it('counts people and the call over both servers, one person with two windows once', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        await until(() => { expect(a.last('room_people')?.others).toBe(1); expect(b.last('room_people')?.others).toBe(1); });
        const again = await join(1, 'owner');
        await pause();
        expect(b.last('room_people').others).toBe(1);

        a.send({ type: 'call_presence', roomId: '1', inCall: true });
        await until(() => expect(b.last('call_people')?.people).toEqual([{ userId: 'owner', name: 'owner' }]));
        a.ws.close();
        await until(() => expect(b.last('call_people')?.people).toEqual([]));
        expect(b.last('room_people').others).toBe(1); // the other window is still here
        again.ws.close();
        await until(() => expect(b.last('room_people').others).toBe(0));
    });

    it('someone who joins later learns who is in the call on the other server', async () => {
        const a = await join(0, 'owner');
        a.send({ type: 'call_presence', roomId: '1', inCall: true });
        await until(() => expect(a.last('call_people')?.people).toHaveLength(1));
        const b = await join(1, 'friend');
        await pause();
        b.send({ type: 'call_presence', roomId: '1', inCall: false }); // how a page asks
        await until(() => expect(b.last('call_people')?.people).toEqual([{ userId: 'owner', name: 'owner' }]));
    });

    it('pointers cross only when somebody is there, and never to the same person', async () => {
        const a = await join(0, 'owner');
        a.send({ type: 'pointer', roomId: '1', x: 1, y: 1 });
        await pause();
        expect(hub.sent.filter(m => m.kind === 'event')).toEqual([]);
        const mine = await join(1, 'owner'), b = await join(1, 'friend');
        await pause();
        a.send({ type: 'pointer', roomId: '1', x: 2, y: 2 });
        await until(() => expect(b.last('pointer')).toMatchObject({ userId: 'owner', x: 2 }));
        expect(mine.last('pointer')).toBeUndefined();
    });

    it('the laser reaches the other windows of the same person, also when nobody else is there', async () => {
        const a = await join(0, 'owner'), here = await join(0, 'owner'), there = await join(1, 'owner');
        await pause();
        a.send({ type: 'laser_pointer', roomId: '1', x: 3, y: 4 });
        for (const window of [here, there]) await until(() => expect(window.last('laser_pointer')).toMatchObject({ userId: 'owner', x: 3, y: 4 }));
        expect(a.last('laser_pointer')).toBeUndefined();
    });
});

it('each change is in the history once, from the server that saved it', async () => {
    const a = await join(0, 'owner'), b = await join(1, 'friend');
    db.data.history = [];
    a.send(draw('one'));
    await until(() => expect(b.last('chat')).toBeDefined());
    b.send({ type: 'update_shape', roomId: '1', shape: shape('one', { x: 5 }) });
    await until(() => expect(a.last('update_shape')).toBeDefined());
    a.send({ type: 'delete_shape', roomId: '1', shapeId: 'one' });
    await until(() => expect(b.last('delete_shape')).toBeDefined());
    expect(db.data.history).toEqual([[1, 'shape_added'], [1, 'shape_changed'], [1, 'shape_deleted']]);
});

it('a big picture that is erased at once does not come back', async () => {
    const a = await join(0, 'owner'), b = await join(1, 'friend');
    const read = vi.spyOn(db.client.chat, 'findUnique').mockImplementation(async ({ where }: any) => {
        const row = db.data.chats.find(c => c.id === where.id);
        await pause(150);
        return row;
    });
    a.send(draw('pic', { data: 'x'.repeat(300_000) }));
    await until(() => expect(read).toHaveBeenCalled());
    a.send({ type: 'delete_shape', roomId: '1', shapeId: 'pic' });
    await until(() => expect(b.last('delete_shape')).toBeDefined());
    await pause(200);
    read.mockRestore();
    expect(b.got.filter(m => m.type === 'chat' || m.type === 'delete_shape').at(-1).type).toBe('delete_shape');
});

describe('who may do what, over two servers', () => {
    it('finishing the interview locks the candidate on the other server', async () => {
        db.data.interview = { roomId: 2, stage: 'CODING', stageEndsAt: null, startedAt: new Date(Date.now() - 1000), endedAt: null, cancelledAt: null, pausedSeconds: null };
        const candidate = await join(1, 'cand', '2'), host = await join(0, 'owner', '2');
        candidate.send({ ...draw('early'), roomId: '2' });
        await until(() => expect(host.last('chat')).toBeDefined());
        host.send({ type: 'interview_stage', roomId: '2', stage: 'DONE' });
        await until(() => expect(candidate.last('interview_state')?.stage).toBe('DONE'));
        // Work that was on its way gets five more seconds
        const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6_000);
        candidate.send({ ...draw('late'), roomId: '2' });
        await pause(100);
        later.mockRestore();
        expect(db.data.chats.map(c => c.shapeId)).toEqual(['early']);
    });

    it('someone who was removed loses the room on the other server', async () => {
        db.data.interview = { roomId: 2, startedAt: new Date(), stageEndsAt: null, endedAt: null };
        const candidate = await join(1, 'cand', '2'), host = await join(0, 'owner', '2');
        db.data.rooms[1].members = [];
        host.send({ type: 'member_removed', roomId: '2', userId: 'cand' });
        await until(() => expect(candidate.last('room_denied')).toMatchObject({ reason: 'denied' }));
    });

    it('a deleted board closes on the other server', async () => {
        const b = await join(1, 'friend');
        const teller = await join(0, 'owner', '2');
        db.data.rooms = db.data.rooms.filter(r => r.id !== 1);
        teller.send({ type: 'room_deleted', roomId: '1' });
        await until(() => expect(b.last('room_denied')).toMatchObject({ reason: 'deleted' }));
    });

    it('a deleted account is closed on the other server', async () => {
        const b = await join(1, 'gone');
        db.data.deleted.add('gone');
        const again = new WebSocket(`ws://localhost:${first}?token=gone`);
        open.push(again);
        again.on('error', () => {});
        await until(() => expect(b.closedWith).toBe(1008));
        expect(b.last('room_denied')).toMatchObject({ reason: 'account' });
    });
});

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
const from = (t: string) => new Uint8Array(Buffer.from(t, 'base64'));
/** What the code editor in a browser does. */
async function editor(c: Client, roomId: string) {
    const doc = new Y.Doc();
    c.ws.on('message', d => {
        const m = JSON.parse(d.toString());
        if (m.type === 'code_sync' || m.type === 'code_update') Y.applyUpdate(doc, from(m.update), 'server');
    });
    doc.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'server') c.send({ type: 'code_update', roomId, update: b64(u) }); });
    c.send({ type: 'code_sync', roomId, stateVector: b64(Y.encodeStateVector(doc)) });
    await until(() => expect(c.last('code_sync')).toBeDefined());
    const text = () => (doc.getMap('files').get('starter') as Y.Map<unknown>).get('text') as Y.Text;
    return { doc, text };
}
const savedCode = (roomId: number) => {
    const d = new Y.Doc();
    Y.applyUpdate(d, db.data.code.get(roomId).state);
    return ((d.getMap('files').get('starter') as Y.Map<unknown>).get('text') as Y.Text).toString();
};

describe('shared code on two servers', () => {
    it('both type at once and end with the same text, which is saved whole', async () => {
        const a = await join(0, 'owner', '11'), b = await join(1, 'friend', '11');
        const one = await editor(a, '11'), two = await editor(b, '11');
        for (let i = 0; i < 20; i++) { one.text().insert(0, 'A'); two.text().insert(0, 'B'); await pause(3); }
        await until(() => {
            expect(one.text().toString()).toBe(two.text().toString());
            expect(one.text().toString().match(/^[AB]+/)![0]).toHaveLength(40);
        });
        await until(() => expect(savedCode(11)).toBe(one.text().toString()));
    });

    it('someone who opens the code later gets edits that are not saved yet', async () => {
        const one = await editor(await join(0, 'owner', '12'), '12');
        await until(() => expect(db.data.code.has(12)).toBe(true));
        one.text().insert(0, 'new ');
        const two = await editor(await join(1, 'friend', '12'), '12');
        await until(() => expect(two.text().toString()).toMatch(/^new /));
    });

    it('someone who was removed gets no more code, also when the message about it was lost', async () => {
        const room = db.data.rooms.find(r => r.id === 13);
        Object.assign(room, { visibility: 'PRIVATE', members: [{ userId: 'friend', role: 'EDITOR' }] });
        const a = await join(0, 'owner', '13'), b = await join(1, 'friend', '13');
        const one = await editor(a, '13');
        await editor(b, '13');
        await servers[1].recheckBusyRooms();
        room.members = [];
        one.text().insert(0, 'x');
        await pause();
        await servers[1].recheckBusyRooms();
        await until(() => expect(b.last('room_denied')).toMatchObject({ reason: 'denied' }));
    });
});

describe.skipIf(process.env.REDIS_TEST_URL)('when Redis goes away', () => {
    const drop = () => { hub.up = false; hub.clients.forEach(c => c.lost()); };
    const back = () => { hub.up = true; hub.clients.forEach(c => c.connected()); };
    /** The two connections of one server. */
    const of = (server: 0 | 1) => [...hub.clients].slice(server * 2, server * 2 + 2);

    it('drawing goes on, and rooms on two servers connect again afterwards', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend'), alone = await join(0, 'solo', '2').catch(() => null);
        drop();
        a.send(draw('during'));
        await until(() => expect(a.last('chat')).toBeDefined());
        expect(db.data.chats).toHaveLength(1);
        expect(b.last('chat')).toBeUndefined();
        const late = await join(1, 'late'); // nobody waits for Redis
        expect(late.last('room_access')).toBeDefined();
        back();
        await until(() => { expect(a.closedWith).toBe(1012); expect(b.closedWith).toBe(1012); });
        expect(alone?.closedWith).toBeUndefined();
    });

    it('a room that is open on one server only stays connected', async () => {
        const a = await join(0, 'owner', '15');
        drop(); back();
        await pause(3300);
        expect(a.closedWith).toBeUndefined();
    });

    it('a drawing of someone who left before Redis was back is not forgotten', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        await until(() => expect(b.last('room_people')?.others).toBe(1));
        of(0).forEach(c => c.lost());
        a.send(draw('during'));
        await until(() => expect(a.last('chat')).toBeDefined());
        a.ws.close();
        await pause();
        of(0).forEach(c => c.connected());
        await until(() => expect(b.last('room_people').others).toBe(0));
        await until(() => expect(b.closedWith).toBe(1012));
    });

    it.each([[0, 1], [1, 0]] as const)('nor of someone who came and left while both servers were cut off (%i is back first)', async (one, other) => {
        const b = await join(1, 'friend');
        drop();
        const a = await join(0, 'owner');
        a.send(draw('during'));
        await until(() => expect(a.last('chat')).toBeDefined());
        a.ws.close();
        await pause();
        hub.up = true;
        of(one).forEach(c => c.connected());
        await pause();
        of(other).forEach(c => c.connected());
        await until(() => expect(b.closedWith).toBe(1012));
    });

    it('shared code is up to date afterwards, although one window stays open', async () => {
        const a = await join(0, 'owner', '14'), b = await join(1, 'friend', '14');
        const one = await editor(a, '14'), two = await editor(b, '14');
        await until(() => expect(db.data.code.has(14)).toBe(true));
        drop();
        one.text().insert(0, 'during ');
        await pause();
        expect(two.text().toString()).not.toMatch(/^during/);
        const late = vi.spyOn(Math, 'random').mockReturnValue(0.99);
        back();
        await until(() => expect(two.text().toString()).toMatch(/^during /));
        expect(b.closedWith).toBeUndefined();
        late.mockRestore();
    });

    it('a connection that does not answer is replaced, once', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        const [speaker] = of(0);
        const { publish, ping } = speaker;
        speaker.publish = speaker.ping = async () => { await pause(50); throw new Error('Command timed out'); };
        const disconnect = vi.spyOn(speaker, 'disconnect').mockImplementation(() => { Object.assign(speaker, { publish, ping }); speaker.lost(); setImmediate(() => speaker.connected()); });
        a.send(draw('during'));
        await until(() => { expect(a.closedWith).toBe(1012); expect(b.closedWith).toBe(1012); });
        expect(disconnect).toHaveBeenCalledOnce();
        const again = await join(0, 'owner');
        await pause(3300);
        expect(again.closedWith).toBeUndefined();
    });
});

it('a server that stopped without a goodbye is forgotten', async () => {
    const a = await join(0, 'owner');
    await join(1, 'friend');
    await until(() => expect(a.last('room_people')?.others).toBe(1));
    servers[0].announcePeople(Date.now() + 71_000);
    await until(() => expect(a.last('room_people').others).toBe(0));
});

// Last: it closes the first server
it('a server that stops says goodbye for its people', async () => {
    const b = await join(1, 'friend'), a = await join(0, 'owner');
    a.send({ type: 'call_presence', roomId: '1', inCall: true });
    await until(() => expect(b.last('call_people')?.people).toHaveLength(1));
    void servers[0].shutdown();
    await until(() => { expect(b.last('room_people').others).toBe(0); expect(b.last('call_people').people).toEqual([]); });
});

/** A server of its own, because it does not come back. `end()` stops it, and gives what is saved at the moment its process would end. */
describe('a server that stops', () => {
    const { setTimeout: later } = globalThis;
    const moment = () => new Promise(done => later(done, 60));
    let next = 2;
    async function another() {
        const at = next++, server = await start(first + at);
        return { at, end: () => server.shutdown().then(() => ({ shapes: db.data.chats.map(c => c.shapeId), code: db.data.code.has(16) && savedCode(16) })) };
    }

    it('saves what was on its way when it said goodbye', async () => {
        const { at, end } = await another();
        const a = await join(at, 'owner'), b = await join(1, 'friend'), c = await join(at, 'owner', '16');
        const { text } = await editor(c, '16');
        // The goodbye is still on its way to these browsers
        a.ws.pause();
        c.ws.pause();
        const ended = end();
        await moment();
        a.send(draw('late'));
        text().insert(0, 'late ');
        await moment();
        a.ws.resume();
        c.ws.resume();
        const saved = await ended;
        expect(saved.shapes).toEqual(['late']);
        expect(saved.code).toMatch(/^late /);
        await until(() => expect(a.closedWith).toBe(1001));
        await until(() => expect(JSON.parse(b.last('chat').message).shape.id).toBe('late'));
    });

    it('waits for a drawing that is being saved', async () => {
        const { at, end } = await another();
        const a = await join(at, 'owner');
        const { create } = db.client.chat;
        const slow = vi.spyOn(db.client.chat, 'create').mockImplementation(async row => { await pause(300); return create(row); });
        a.send(draw('slow'));
        await until(() => expect(slow).toHaveBeenCalled());
        expect((await end()).shapes).toEqual(['slow']);
        slow.mockRestore();
    });

    it('does not wait forever for a browser that does not answer, or for the database', async () => {
        const { at, end } = await another();
        const a = await join(at, 'owner'), b = await join(at, 'friend');
        const stuck = vi.spyOn(db.client.chat, 'create').mockReturnValue(new Promise(() => {}));
        a.send(draw('stuck'));
        await until(() => expect(stuck).toHaveBeenCalled());
        a.ws.pause();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            let ended = false;
            const all = end().then(() => { ended = true; });
            await moment();
            expect(b.closedWith).toBe(1001);
            vi.advanceTimersByTime(7_900);
            await moment();
            expect(ended).toBe(false);
            vi.advanceTimersByTime(200);
            await moment();
            expect(ended).toBe(false); // the drawing gets a little longer
            vi.advanceTimersByTime(3_000);
            await all;
        } finally {
            vi.useRealTimers();
            stuck.mockRestore();
        }
    });
});
