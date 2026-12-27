import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import net, { type Socket } from 'node:net';
import WebSocket from 'ws';

/**
 * A real PostgreSQL that goes away. Only with DATABASE_TEST_URL, an empty database on this computer with our
 * migrations. The server reaches it through a small door that these tests close.
 */
const url = process.env.DATABASE_TEST_URL;
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => ({ sub: t, name: t }),
    createClerkClient: () => ({ users: { getUser: async () => ({ fullName: null, username: null }) } })
}));

/** So many answers to a new row get lost, together with the connection. */
let loseAnswers = 0;
const pairs = new Set<Socket>();
let door: net.Server, doorPort: number;
const listen = (port: number) => new Promise<number>(ok => {
    const { hostname, port: real } = new URL(url!);
    door = net.createServer(here => {
        const there = net.connect(Number(real) || 5432, hostname);
        for (const s of [here, there]) { pairs.add(s); s.on('error', () => {}); s.on('close', () => { here.destroy(); there.destroy(); pairs.delete(s); }); }
        here.on('data', d => there.write(d));
        there.on('data', d => {
            if (!loseAnswers || !d.includes('INSERT 0 1')) return void here.write(d);
            loseAnswers--;
            here.destroy();
        });
    });
    door.listen(port, '127.0.0.1', () => ok((door.address() as net.AddressInfo).port));
});
const cut = () => pairs.forEach(s => s.destroy());
const close = () => { door.close(); cut(); };

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = (check: () => void | Promise<void>) => vi.waitFor(check, { timeout: 25_000, interval: 20 });
const shape = (id: string, x = 0) => ({ type: 'chat', message: JSON.stringify({ shape: { id, x } }) });
const move = (id: string, x: number) => ({ type: 'update_shape', shape: { id, x } });

describe.skipIf(!url)('a real database that goes away', { timeout: 90_000 }, () => {
    let app: typeof import('./index'), db: typeof import('@repo/db/client')['prismaClient'], roomId: number;
    const open: WebSocket[] = [];
    let n = 0;

    beforeAll(async () => {
        doorPort = await listen(0);
        const through = new URL(url!);
        through.hostname = '127.0.0.1';
        through.port = String(doorPort);
        through.searchParams.set('connection_limit', '5');
        process.env.DATABASE_URL = through.href;
        process.env.PORT = String(26000 + Math.floor(Math.random() * 2000));
        delete process.env.REDIS_URL;
        app = await import('./index');
        const { prismaClient } = await import('@repo/db/client');
        db = new (prismaClient.constructor as new (options: object) => typeof prismaClient)({ datasourceUrl: url });
        await db.user.upsert({ where: { id: 'owner' }, update: {}, create: { id: 'owner', email: 'owner@example.com', password: '', name: 'owner' } });
        roomId = (await db.room.create({ data: { slug: `away-${Date.now()}`, adminId: 'owner' } })).id;
    }, 60_000);
    afterEach(() => { loseAnswers = 0; open.splice(0).forEach(w => w.terminate()); });
    afterAll(async () => {
        await app.shutdown();
        const mine = { where: { roomId } };
        await db.chat.deleteMany(mine); await db.roomMessage.deleteMany(mine); await db.room.delete({ where: { id: roomId } });
        await db.$disconnect();
        close();
    }, 30_000);

    async function join() {
        const ws = new WebSocket(`ws://localhost:${process.env.PORT}?token=owner`), got: any[] = [];
        open.push(ws);
        ws.on('message', d => got.push(JSON.parse(d.toString())));
        await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad); });
        ws.send(JSON.stringify({ type: 'join_room', roomId }));
        await until(() => expect(got.some(m => m.type === 'room_access')).toBe(true));
        return { got, send: (m: object) => { ws.send(JSON.stringify({ ...m, roomId, n: ++n })); return n; } };
    }
    const saved = (c: { got: any[] }) => c.got.filter(m => m.type === 'saved').length;
    const xOf = async (shapeId: string) => (await db.chat.findMany({ where: { roomId, shapeId } })).map(r => JSON.parse(r.message).shape.x);

    it('saves in the right order what was drawn while it was away', async () => {
        const a = await join();
        a.send(shape('old')); a.send(shape('gone'));
        await until(() => expect(saved(a)).toBe(2));
        close();
        a.send(shape('new')); a.send(move('new', 1)); a.send(move('new', 2));
        a.send(move('old', 3)); a.send({ type: 'delete_shape', shapeId: 'gone' });
        a.send(shape('brief')); a.send({ type: 'delete_shape', shapeId: 'brief' });
        a.send({ type: 'group_message', message: 'hello' });
        await pause(3_000);
        expect(saved(a)).toBe(2);
        await listen(doorPort);
        await until(() => expect(saved(a)).toBe(10));
        expect([await xOf('new'), await xOf('old'), await xOf('gone'), await xOf('brief')]).toEqual([[2], [3], [], []]);
        expect(await db.roomMessage.count({ where: { roomId, message: 'hello' } })).toBe(1);
    });

    it('does not save twice what it saved without telling us', async () => {
        const a = await join();
        loseAnswers = 2;
        a.send(shape('once'));
        a.send({ type: 'group_message', message: 'only once' });
        await until(() => expect(saved(a)).toBe(2));
        expect(loseAnswers).toBe(0);
        expect(await xOf('once')).toEqual([0]);
        expect(await db.roomMessage.count({ where: { roomId, message: 'only once' } })).toBe(1);
    });

    it('a large picture that is sent again has the time it needs', async () => {
        const a = await join();
        const data = 'x'.repeat(24_000_000);
        a.send({ type: 'chat', message: JSON.stringify({ shape: { id: 'picture', x: 1, data } }), again: 5_000 });
        a.send({ type: 'chat', message: JSON.stringify({ shape: { id: 'picture', x: 2, data } }), again: 5_000 });
        await vi.waitFor(() => expect(saved(a)).toBe(2), { timeout: 60_000, interval: 50 });
        expect(await xOf('picture')).toEqual([2]);
    });

    it('two windows that bring the same shape again at the same moment make one row', async () => {
        const windows = await Promise.all(Array.from({ length: 5 }, join));
        windows.forEach((w, x) => w.send({ ...shape('twice', x), again: 5_000 }));
        await until(() => windows.forEach(w => expect(saved(w)).toBe(1)));
        expect(await xOf('twice')).toHaveLength(1);
    });
});
