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
        async quit() { await this.answer(); }
        disconnect() { hub.clients.delete(this); }
    }
    return { Redis };
});

const db = vi.hoisted(() => {
    const now = new Date();
    const data = { rooms: [] as any[], chats: [] as any[], code: new Map<number, any>(), interview: null as any, deleted: new Set<string>() };
    const withMembers = (r: any, ids: string[]) => ({ ...r, interview: data.interview?.roomId === r.id ? data.interview : null, members: r.members.filter((m: any) => ids.includes(m.userId)) });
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
            create: async ({ data: row }: any) => { const saved = { id: data.chats.length + 1, ...row }; data.chats.push(saved); return saved; },
            findFirst: async ({ where }: any) => data.chats.find(c => matches(c, where)) ?? null,
            findUnique: async ({ where }: any) => data.chats.find(c => c.id === where.id) ?? null,
            update: async ({ where, data: d }: any) => Object.assign(data.chats.find(c => c.id === where.id), d),
            deleteMany: async ({ where }: any) => { data.chats = data.chats.filter(c => !matches(c, where)); }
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
        $queryRaw: async () => []
    };
    return { data, client, now };
});
vi.mock('@repo/db/client', () => ({ prismaClient: db.client }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => ({ sub: t, name: t }),
    createClerkClient: () => ({ users: { getUser: async () => ({ fullName: null, username: null }) } })
}));

process.env.REDIS_URL = process.env.REDIS_TEST_URL ?? 'redis://pretended';
const first = 41000 + Math.floor(Math.random() * 9000) * 2;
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
/** Opens a window on server 0 or 1 and joins the room. */
async function join(server: 0 | 1, user: string, roomId = '1'): Promise<Client> {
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
            { id: 2, slug: 'secret', adminId: 'owner', visibility: 'PRIVATE', shareKey: null, members: [{ userId: 'cand', role: 'CANDIDATE' }] }
        ],
        chats: [], interview: null
    });
    db.data.code.clear();
    db.data.deleted.clear();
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

describe('shared code on two servers', () => {
    const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
    const from = (t: string) => new Uint8Array(Buffer.from(t, 'base64'));
    /** What the code editor in a browser does. */
    async function editor(c: Client) {
        const doc = new Y.Doc();
        c.ws.on('message', d => {
            const m = JSON.parse(d.toString());
            if (m.type === 'code_sync' || m.type === 'code_update') Y.applyUpdate(doc, from(m.update), 'server');
        });
        doc.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'server') c.send({ type: 'code_update', roomId: '1', update: b64(u) }); });
        c.send({ type: 'code_sync', roomId: '1', stateVector: b64(Y.encodeStateVector(doc)) });
        await until(() => expect(c.last('code_sync')).toBeDefined());
        const text = () => (doc.getMap('files').get('starter') as Y.Map<unknown>).get('text') as Y.Text;
        return { doc, text };
    }

    it('both type at once and end with the same text, which is saved whole', async () => {
        const a = await join(0, 'owner'), b = await join(1, 'friend');
        const one = await editor(a), two = await editor(b);
        for (let i = 0; i < 20; i++) { one.text().insert(0, 'A'); two.text().insert(0, 'B'); await pause(3); }
        await until(() => {
            expect(one.text().toString()).toBe(two.text().toString());
            expect(one.text().toString().match(/^[AB]+/)![0]).toHaveLength(40);
        });
        const saved = () => { const d = new Y.Doc(); Y.applyUpdate(d, db.data.code.get(1).state); return ((d.getMap('files').get('starter') as Y.Map<unknown>).get('text') as Y.Text).toString(); };
        await until(() => expect(saved()).toBe(one.text().toString()));
    });

    it('someone who opens the code later gets edits that are not saved yet', async () => {
        const one = await editor(await join(0, 'owner'));
        await until(() => expect(db.data.code.has(1)).toBe(true));
        one.text().insert(0, 'new ');
        const two = await editor(await join(1, 'friend'));
        await until(() => expect(two.text().toString()).toMatch(/^new /));
    });
});

describe.skipIf(process.env.REDIS_TEST_URL)('when Redis goes away', () => {
    const drop = () => { hub.up = false; hub.clients.forEach(c => c.lost()); };
    const back = () => { hub.up = true; hub.clients.forEach(c => c.connected()); };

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
        const a = await join(0, 'owner');
        drop(); back();
        await pause(3300);
        expect(a.closedWith).toBeUndefined();
    });
});

it('a server that stopped without a goodbye is forgotten', async () => {
    const a = await join(0, 'owner');
    await join(1, 'friend');
    await until(() => expect(a.last('room_people')?.others).toBe(1));
    servers[0].announcePeople(Date.now() + 71_000);
    await until(() => expect(a.last('room_people').others).toBe(0));
});
