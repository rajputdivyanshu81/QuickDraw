import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

const db = vi.hoisted(() => {
    process.env.PORT = String(20000 + Math.floor(Math.random() * 20000));
    return {
        user: { upsert: vi.fn() },
        room: { findUnique: vi.fn(), create: vi.fn() },
        chat: { create: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
        roomMessage: { create: vi.fn() }
    };
});
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => ({ sub: t, name: t }) }));

const { wss } = await import('./index');

interface Row { id: number; slug: string; adminId: string; visibility: string; members: { userId: string; role: string }[] }
let rooms: Row[];
const open: WebSocket[] = [];
const pause = (ms = 60) => new Promise(r => setTimeout(r, ms));

beforeEach(() => {
    vi.clearAllMocks();
    rooms = [
        { id: 1, slug: 'open', adminId: 'owner', visibility: 'LINK', members: [] },
        { id: 2, slug: 'secret', adminId: 'owner', visibility: 'PRIVATE', members: [{ userId: 'cand', role: 'CANDIDATE' }] }
    ];
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        await pause(15); // slow enough for events to overtake the join
        const r = rooms.find(r => (where.id ? r.id === where.id : r.slug === where.slug));
        return r ? { ...r, members: r.members.filter(m => m.userId === select.members.where.userId) } : null;
    });
    db.room.create.mockImplementation(async ({ data }: any) => {
        const r = { id: 50, visibility: 'LINK', members: [], ...data };
        rooms.push(r);
        return r;
    });
    db.roomMessage.create.mockResolvedValue({ id: 9 });
    db.chat.findFirst.mockResolvedValue({ id: 3 });
});
afterEach(async () => { open.splice(0).forEach(w => w.terminate()); await pause(); });
afterAll(() => { wss.close(); });

async function connect(user: string) {
    const ws = new WebSocket(`ws://localhost:${process.env.PORT}?token=${user}`);
    open.push(ws);
    const got: any[] = [];
    ws.on('message', d => got.push(JSON.parse(d.toString())));
    await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad); });
    return { got, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}
const draw = (roomId: string | number, id = 'abc') =>
    ({ type: 'chat', roomId, message: JSON.stringify({ shape: { id, type: 'rect' } }) });

it('link room: a stranger can join and draw, and others see it', async () => {
    const a = await connect('owner'), b = await connect('stranger');
    a.send({ type: 'join_room', roomId: '1' });
    b.send({ type: 'join_room', roomId: '1' });
    await pause();
    b.send(draw('1'));
    await pause();
    expect(db.chat.create).toHaveBeenCalledWith({ data: expect.objectContaining({ roomId: 1, userId: 'stranger' }) });
    expect(a.got).toContainEqual(expect.objectContaining({ type: 'chat', roomId: '1' }));
});

it('keeps a shape sent immediately after joining', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '1' });
    a.send(draw('1'));
    await pause(100);
    expect(db.chat.create).toHaveBeenCalledTimes(1);
});

it('people who joined by id and by name share a room, each with their own key', async () => {
    const a = await connect('owner'), b = await connect('friend');
    a.send({ type: 'join_room', roomId: 1 });
    b.send({ type: 'join_room', roomId: 'open' });
    await pause();
    a.send(draw(1));
    await pause();
    expect(b.got).toContainEqual(expect.objectContaining({ type: 'chat', roomId: 'open' }));
});

it('private room: a member gets in, a stranger is told no and receives nothing', async () => {
    const c = await connect('cand'), s = await connect('stranger');
    c.send({ type: 'join_room', roomId: '2' });
    s.send({ type: 'join_room', roomId: 'secret' });
    await pause();
    expect(s.got).toEqual([{ type: 'room_denied', roomId: 'secret', reason: 'denied' }]);
    c.send(draw('2'));
    await pause();
    expect(db.chat.create).toHaveBeenCalledTimes(1);
    expect(s.got).toHaveLength(1);
});

it('lets someone in who asks again after being invited', async () => {
    const s = await connect('late');
    s.send({ type: 'join_room', roomId: '2' });
    await pause();
    rooms[1]!.members.push({ userId: 'late', role: 'CANDIDATE' });
    s.send({ type: 'join_room', roomId: '2' });
    s.send(draw('2'));
    await pause(100);
    expect(db.chat.create).toHaveBeenCalledTimes(1);
});

const events = [
    draw('2'),
    { type: 'update_shape', roomId: '2', shape: { id: 'abc' } },
    { type: 'delete_shape', roomId: '2', shapeId: 'abc' },
    { type: 'group_message', roomId: '2', message: 'hi' },
    { type: 'voice_query', roomId: '2' },
    { type: 'voice_ready', roomId: '2' },
    { type: 'voice_left', roomId: '2' },
    { type: 'voice_request', roomId: '2' },
    { type: 'voice_accept', roomId: '2', targetUserId: 'cand' },
    { type: 'voice_signal', roomId: '2', targetUserId: 'cand', signal: { type: 'offer' } },
    { type: 'laser_pointer', roomId: '2', x: 1, y: 2 }
];
it.each(events)('outsider cannot use $type, a member can', async (event) => {
    const c = await connect('cand'), o = await connect('owner'), s = await connect('stranger');
    c.send({ type: 'join_room', roomId: '2' });
    o.send({ type: 'join_room', roomId: '2' });
    s.send({ type: 'join_room', roomId: '2' });
    await pause();
    s.send(event);
    await pause();
    expect(c.got).toEqual([]);
    for (const f of [db.chat.create, db.chat.update, db.chat.deleteMany, db.roomMessage.create]) expect(f).not.toHaveBeenCalled();
    o.send(event); // same event from a member arrives, so the check above means something
    await pause();
    expect(c.got).toContainEqual(expect.objectContaining({ type: event.type, roomId: '2' }));
});

it('an older tab of the same user still saves', async () => {
    const first = await connect('owner');
    first.send({ type: 'join_room', roomId: '1' });
    await pause();
    const second = await connect('owner');
    second.send({ type: 'join_room', roomId: '1' });
    await pause();
    first.send(draw('1'));
    await pause();
    expect(db.chat.create).toHaveBeenCalledTimes(1);
    expect(second.got).toContainEqual(expect.objectContaining({ type: 'chat' }));
});

it('creates a room for an unknown name but not an unknown number', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '999' });
    a.send({ type: 'join_room', roomId: 'brand-new' });
    await pause(100);
    expect(db.room.create).toHaveBeenCalledTimes(1);
    expect(db.room.create).toHaveBeenCalledWith({ data: { slug: 'brand-new', adminId: 'owner' } });
    expect(a.got).toEqual([{ type: 'room_denied', roomId: '999', reason: 'missing' }]);
});

it('retries access after a database error', async () => {
    db.room.findUnique.mockRejectedValueOnce(new Error('db down'));
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '1' });
    await pause();
    a.send(draw('1'));
    await pause();
    expect(db.chat.create).toHaveBeenCalledTimes(1);
});

it('stops delivering after leave_room', async () => {
    const a = await connect('owner'), b = await connect('friend');
    a.send({ type: 'join_room', roomId: 1 });
    b.send({ type: 'join_room', roomId: 1 });
    await pause();
    b.send({ type: 'leave_room', roomId: 1 });
    await pause();
    a.send(draw(1));
    await pause();
    expect(b.got).toEqual([]);
});

it('ignores wildcard shape ids and keeps unknown shape fields', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '1' });
    for (const shapeId of ['%', 'a_c', '']) a.send({ type: 'delete_shape', roomId: '1', shapeId });
    const shape = { id: 'abc', type: 'future', nested: { a: [1] } };
    a.send({ type: 'update_shape', roomId: '1', shape });
    await pause(100);
    expect(db.chat.deleteMany).not.toHaveBeenCalled();
    expect(JSON.parse(db.chat.update.mock.calls[0]![0].data.message)).toEqual({ shape });
});
