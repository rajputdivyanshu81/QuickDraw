import fc from 'fast-check';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import net, { type Socket } from 'node:net';
import WebSocket from 'ws';
import { MAX_MESSAGE_BYTES, MAX_PICTURE_BYTES } from '@repo/common/limits';

const db = vi.hoisted(() => {
    process.env.PORT = String(20000 + Math.floor(Math.random() * 3000));
    const db = {
        user: { upsert: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
        room: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
        chat: { create: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
        roomMessage: { create: vi.fn(), findFirst: vi.fn() },
        interview: { findUnique: vi.fn(), update: vi.fn() },
        $queryRaw: vi.fn(),
        $executeRaw: vi.fn(),
        $transaction: (work: (tx: unknown) => unknown): unknown => work(db)
    };
    return db;
});
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
/** Set to make the check of a login wait. */
let checking: Promise<void> | undefined;
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => {
        await checking;
        if (t === 'expired') throw new Error('expired');
        return { sub: t, name: t };
    }
}));

const timers = vi.spyOn(globalThis, 'setInterval');
const { server, wss, recheckBusyRooms, closeDeletedAccounts } = await import('./index');
/** Pings everyone, and ends connections that did not answer the last time. */
const heartbeat = timers.mock.calls.find(([, ms]) => ms === 30_000)![0] as () => void;
timers.mockRestore();

interface Row { id: number; slug: string; adminId: string; visibility: string; shareKey: string | null; members: { userId: string; role: string }[] }
let rooms: Row[];
const open: WebSocket[] = [];
const pause = (ms = 60) => new Promise(r => setTimeout(r, ms));

beforeEach(() => {
    vi.clearAllMocks();
    rooms = [
        { id: 1, slug: 'open', adminId: 'owner', visibility: 'LINK', shareKey: null, members: [] },
        { id: 2, slug: 'secret', adminId: 'owner', visibility: 'PRIVATE', shareKey: null, members: [{ userId: 'cand', role: 'CANDIDATE' }] },
        { id: 3, slug: 'shared', adminId: 'owner', visibility: 'LINK', shareKey: 'k', members: [{ userId: 'ed', role: 'EDITOR' }, { userId: 'vi', role: 'VIEWER' }] }
    ];
    db.room.findMany.mockImplementation(async ({ where, select }: any) => {
        await pause(15);
        return rooms.filter(r => where.id.in.includes(r.id)).map(r => ({ ...r, members: r.members.filter(m => select.members.where.userId.in.includes(m.userId)) }));
    });
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        await pause(15); // slow enough for events to overtake the join
        const r = rooms.find(r => (where.id ? r.id === where.id : r.slug === where.slug));
        return r ? { ...r, members: r.members.filter(m => m.userId === select.members?.where.userId) } : null;
    });
    db.room.create.mockImplementation(async ({ data }: any) => {
        const r = { id: 50, visibility: 'LINK', shareKey: null, members: [], ...data };
        rooms.push(r);
        return r;
    });
    db.room.updateMany.mockResolvedValue({ count: 1 });
    db.roomMessage.create.mockResolvedValue({ id: 9 });
    db.chat.create.mockResolvedValue({ id: 3 });
    db.chat.deleteMany.mockResolvedValue({ count: 1 });
    db.chat.findFirst.mockResolvedValue({ id: 3 });
});
afterEach(async () => { clients.length = 0; open.splice(0).forEach(w => w.terminate()); await pause(); });
afterAll(() => { wss.close(); });

interface Client { got: any[]; /** What this window was told it may do. */ access: any[]; /** The answers to `room_people`, which come with every join. */ others: number[]; ws: WebSocket; closedWith?: number; send(m: unknown): void }
const clients: Client[] = [];
const until = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 10 });

async function connect(user: string): Promise<Client> {
    const ws = new WebSocket(`ws://localhost:${process.env.PORT}?token=${user}`);
    open.push(ws);
    const got: any[] = [];
    const others: number[] = [];
    const access: any[] = [];
    ws.on('message', d => {
        const message = JSON.parse(d.toString());
        if (message.type === 'room_people') others.push(message.others);
        else if (message.type === 'room_access') access.push(message);
        else got.push(message);
    });
    await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad); });
    const client: Client = { got, access, others, ws, send: (m: unknown) => ws.send(JSON.stringify(m)) };
    ws.on('close', code => { client.closedWith = code; });
    clients.push(client);
    return client;
}

/** Sends a message everyone in the room gets, sender included, and waits for it. */
let pings = 0;
async function ping(c: Client, roomId: string | number) {
    const message = `ping-${++pings}`;
    c.send({ type: 'group_message', roomId, message });
    await until(() => expect(c.got).toContainEqual(expect.objectContaining({ message })));
}
async function join(c: Client, roomId: string | number) {
    c.send({ type: 'join_room', roomId });
    await ping(c, roomId);
}
/** Waits until everything this client already sent has been handled. */
async function settle(c: Client) {
    await join(c, `lobby-${++pings}`);
    await pause(40);
}
function reset() {
    clients.forEach(c => { c.got.length = 0; });
    vi.clearAllMocks();
}
const withoutPings = (c: Client) => c.got.filter(m => !String(m.message).startsWith('ping-'));

const draw = (roomId: string | number, id = 'abc') =>
    ({ type: 'chat', roomId, message: JSON.stringify({ shape: { id, type: 'rect' } }) });

it('link room: a stranger can join and draw, and others see it', async () => {
    const a = await connect('owner'), b = await connect('stranger');
    await join(a, '1'); await join(b, '1');
    b.send(draw('1'));
    await until(() => expect(a.got).toContainEqual(expect.objectContaining({ type: 'chat', roomId: '1' })));
    expect(db.chat.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roomId: 1, userId: 'stranger', shapeId: 'abc' }) }));
});

it('keeps a shape sent immediately after joining', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '1' });
    a.send(draw('1'));
    await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
});

it('people who joined by id and by name share a room, each with their own key', async () => {
    const a = await connect('owner'), b = await connect('friend');
    await join(a, 1); await join(b, 'open');
    a.send(draw(1));
    await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'chat', roomId: 'open' })));
});

it('private room: a stranger is told no, and can get in after an invite', async () => {
    const s = await connect('late');
    s.send({ type: 'join_room', roomId: 'secret' });
    await until(() => expect(s.got).toEqual([{ type: 'room_denied', roomId: 'secret', reason: 'denied' }]));
    rooms[1]!.members.push({ userId: 'late', role: 'CANDIDATE' });
    await join(s, 'secret');
});

const events = [
    draw('2'),
    { type: 'update_shape', roomId: '2', shape: { id: 'abc' } },
    { type: 'delete_shape', roomId: '2', shapeId: 'abc' },
    { type: 'group_message', roomId: '2', message: 'hi' },
    { type: 'laser_pointer', roomId: '2', x: 1, y: 2 },
    { type: 'pointer', roomId: '2', x: 1, y: 2 }
];
it.each(events)('$type stays inside the room', async (event) => {
    const c = await connect('cand'), o = await connect('owner'), s = await connect('stranger');
    await join(c, '2'); await join(o, '2');
    await join(s, '1'); // a member of another room, not just someone with no room
    s.send({ type: 'join_room', roomId: '2' });
    await until(() => expect(s.got.at(-1)?.type).toBe('room_denied'));
    reset();

    s.send(event);
    await settle(s);
    expect(c.got).toEqual([]);
    for (const f of [db.chat.create, db.chat.update, db.chat.deleteMany]) expect(f).not.toHaveBeenCalled();
    expect(db.roomMessage.create.mock.calls.filter(([a]) => a.data.roomId === 2)).toEqual([]);

    reset();
    o.send(event);
    await until(() => expect(c.got).toContainEqual(expect.objectContaining({ type: event.type, roomId: '2' })));
    await settle(o);
    expect(withoutPings(s)).toEqual([]);
});

it('only changes shapes in its own room', async () => {
    const a = await connect('owner');
    await join(a, '1');
    // Also finds a row from before there was a column for the id
    const where = { roomId: 1, OR: [{ shapeId: 'abc' }, { shapeId: null, message: { contains: '"id":"abc"' } }] };
    a.send({ type: 'delete_shape', roomId: '1', shapeId: 'abc' });
    await until(() => expect(db.chat.deleteMany).toHaveBeenCalledWith({ where }));
    a.send({ type: 'update_shape', roomId: '1', shape: { id: 'abc' } });
    await until(() => expect(db.chat.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where })));
});

it('does not bring back a deleted shape, but waits for one that is still being saved', async () => {
    const a = await connect('owner'), b = await connect('friend');
    await join(a, 1); await join(b, 1);
    db.chat.findFirst.mockResolvedValue(null);
    a.send({ type: 'update_shape', roomId: 1, shape: { id: 'gone' } });
    await until(() => expect(db.chat.findFirst).toHaveBeenCalled());
    await settle(a); await settle(b);
    expect(withoutPings(b)).toEqual([]);
    expect(db.chat.update).not.toHaveBeenCalled();

    db.chat.findFirst.mockClear();
    db.chat.findFirst.mockResolvedValue({ id: 3 });
    let saved = () => {};
    db.chat.create.mockReturnValueOnce(new Promise(done => { saved = () => done({ id: 3 }); }));
    a.send(draw(1, 'fresh'));
    a.send({ type: 'update_shape', roomId: 1, shape: { id: 'fresh' } });
    await settle(a);
    expect(db.chat.findFirst).not.toHaveBeenCalled();
    saved();
    await until(() => expect(withoutPings(b).map((m: { type: string }) => m.type)).toEqual(['chat', 'update_shape']));
});

it('leaving stops both receiving and writing', async () => {
    const a = await connect('owner'), b = await connect('friend');
    await join(a, 1); await join(b, 1);
    b.send({ type: 'leave_room', roomId: 1 });
    await settle(b);
    reset();
    b.send(draw(1));
    await settle(b);
    expect(db.chat.create).not.toHaveBeenCalled();
    a.send(draw(1));
    await settle(a);
    expect(withoutPings(b)).toEqual([]);
});

it('leaving while the join is still being checked wins', async () => {
    const a = await connect('owner'), b = await connect('friend');
    await join(a, 1);
    b.send({ type: 'join_room', roomId: 1 });
    b.send({ type: 'leave_room', roomId: 1 });
    await settle(b);
    reset();
    a.send(draw(1));
    await settle(a);
    expect(withoutPings(b)).toEqual([]);
});

it('join, leave, join in quick succession ends up inside', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: 1 });
    a.send({ type: 'leave_room', roomId: 1 });
    await join(a, 1);
    await settle(a);
    expect(a.got.filter(m => m.type === 'room_denied')).toEqual([]);
    a.send(draw(1));
    await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
});

it('an older tab of the same user still saves', async () => {
    const first = await connect('owner');
    await join(first, '1');
    const second = await connect('owner');
    await join(second, '1');
    first.send(draw('1'));
    await until(() => expect(second.got).toContainEqual(expect.objectContaining({ type: 'chat' })));
    expect(db.chat.create).toHaveBeenCalledTimes(1);
});

it('every window of one person stays live', async () => {
    const room = await connect('owner'), desk = await connect('owner'), friend = await connect('friend');
    await join(room, '1'); await join(desk, '1'); await join(friend, '1');
    reset();
    friend.send(draw('1'));
    for (const c of [room, desk]) await until(() => expect(c.got).toContainEqual(expect.objectContaining({ type: 'chat' })));
});

describe('pointers', () => {
    it('go to the other people only, and are never saved', async () => {
        const a = await connect('owner'), again = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(again, 'open'); await join(b, 'open');
        reset();
        a.send({ type: 'pointer', roomId: '1', x: 1.5, y: -2 });
        await until(() => expect(b.got).toContainEqual({ type: 'pointer', roomId: 'open', userId: 'owner', name: 'owner', x: 1.5, y: -2 }));
        await settle(a);
        expect(again.got).toEqual([]);
        expect(withoutPings(a)).toEqual([]);
        expect(db.chat.create).not.toHaveBeenCalled();
    });

    it('everyone knows how many others are here, and one person with two windows counts once', async () => {
        const a = await connect('owner');
        await join(a, '1');
        expect(a.others.at(-1)).toBe(0);
        const b = await connect('friend'), b2 = await connect('friend');
        await join(b, '1');
        await until(() => expect([a.others.at(-1), b.others.at(-1)]).toEqual([1, 1]));
        const told = a.others.length;
        await join(b2, 'open');
        b2.send({ type: 'room_people', roomId: 'open' });
        await until(() => expect(b2.others.at(-1)).toBe(1));
        b.ws.close();
        await pause(80);
        expect(a.others.length).toBe(told);
        b2.send({ type: 'leave_room', roomId: 'open' });
        await until(() => expect(a.others.at(-1)).toBe(0));
    });

    it('nobody outside the room learns how many are in it', async () => {
        const o = await connect('owner'), s = await connect('stranger');
        await join(o, '2');
        s.send({ type: 'join_room', roomId: '2' });
        s.send({ type: 'room_people', roomId: '2' });
        await until(() => expect(s.got.at(-1)?.type).toBe('room_denied'));
        await pause(60);
        expect(s.others).toEqual([]);
        expect(o.others.at(-1)).toBe(0);
    });
});

describe('a deleted board', () => {
    it('closes for everyone who has it open, and nobody can use the message on a board that exists', async () => {
        const a = await connect('owner'), b = await connect('friend'), other = await connect('late');
        await join(a, '1'); await join(b, 'open');
        reset();
        other.send({ type: 'room_deleted', roomId: '1' });
        await settle(other);
        expect([...a.got, ...b.got]).toEqual([]);

        rooms = rooms.filter(r => r.id !== 1);
        other.send({ type: 'room_deleted', roomId: '1' });
        await until(() => expect(b.got).toContainEqual({ type: 'room_denied', roomId: 'open', reason: 'deleted' }));
        await until(() => expect(a.got).toContainEqual({ type: 'room_denied', roomId: '1', reason: 'deleted' }));
    });

    it('closes when a drawing can no longer be saved', async () => {
        const b = await connect('friend');
        await join(b, '1');
        rooms = rooms.filter(r => r.id !== 1);
        db.chat.create.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'P2003' }));
        b.send(draw('1'));
        await until(() => expect(b.got).toContainEqual({ type: 'room_denied', roomId: '1', reason: 'deleted' }));
    });

    it('remembers when the owner opened a board, not when a guest did', async () => {
        const b = await connect('friend');
        await join(b, '1');
        expect(db.room.updateMany).not.toHaveBeenCalled();
        db.room.updateMany.mockRejectedValue(new Error('down')); // must not stop anyone from drawing
        const a = await connect('owner');
        await join(a, '1');
        expect(db.room.updateMany).toHaveBeenCalledWith({ where: { id: 1 }, data: { lastOpenedAt: expect.any(Date) } });
    });
});

describe('an account that was deleted', () => {
    const gone = new Set<string>();
    beforeEach(() => {
        gone.clear();
        db.user.upsert.mockImplementation(async ({ where }: any) => { if (gone.has(where.id)) throw Object.assign(new Error('unique'), { code: 'P2002' }); });
        db.user.findUnique.mockImplementation(async ({ where }: any) => ({ password: gone.has(where.id) ? 'deleted-account' : '' }));
        db.$queryRaw.mockImplementation(async (_: unknown, id: string) => [{ password: gone.has(id) ? 'deleted-account' : '' }]);
        db.user.findMany.mockImplementation(async ({ where }: any) => where.id.in.filter((id: string) => gone.has(id)).map((id: string) => ({ id })));
        db.room.findMany.mockImplementation(async ({ where }: any) => rooms.filter(r => where.id.in.includes(r.id)).map(({ id }) => ({ id })));
    });
    // A later test connects as the same person, and the regular look must find nobody deleted then
    afterEach(() => {
        gone.clear();
        db.user.upsert.mockReset(); db.user.findUnique.mockReset(); db.user.findMany.mockReset(); db.$queryRaw.mockReset();
        db.user.findMany.mockResolvedValue([]);
    });
    const closed = async (c: Client) => { await until(() => expect(c.closedWith).toBeDefined()); return c.closedWith; };

    it('is refused, and then its windows and its boards are closed for everyone', async () => {
        rooms.push({ id: 4, slug: 'other', adminId: 'friend', visibility: 'LINK', shareKey: null, members: [] });
        const a = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(a, '4'); await join(b, 'open'); await join(b, '4');
        rooms = rooms.filter(r => r.adminId !== 'owner');
        gone.add('owner');
        await expect(connect('owner')).rejects.toThrow('401');
        expect(await closed(a)).toBe(1008);
        expect(a.got).toContainEqual({ type: 'room_denied', roomId: '1', reason: 'account' });
        await until(() => expect(b.got).toContainEqual({ type: 'room_denied', roomId: 'open', reason: 'deleted' }));
        // The board of the other person goes on
        b.send(draw('4'));
        await until(() => expect(db.chat.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ roomId: 4, userId: 'friend' }) })));
        expect(b.got).not.toContainEqual(expect.objectContaining({ type: 'room_denied', roomId: '4' }));
    });

    it('cannot make a new room from a window that is still open', async () => {
        const a = await connect('owner');
        await join(a, '1');
        gone.add('owner');
        a.send({ type: 'join_room', roomId: 'brand-new' });
        await until(() => expect(a.got).toContainEqual(expect.objectContaining({ type: 'room_error', roomId: 'brand-new' })));
        expect(db.room.create).not.toHaveBeenCalled();
    });

    it('closes its boards at the next look when the database did not answer', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(b, 'open');
        rooms = rooms.filter(r => r.adminId !== 'owner');
        gone.add('owner');
        db.room.findMany.mockRejectedValueOnce(new Error('down'));
        await expect(closeDeletedAccounts()).rejects.toThrow('down');
        expect(await closed(a)).toBe(1008);
        expect(b.got).not.toContainEqual(expect.objectContaining({ type: 'room_denied' }));
        await closeDeletedAccounts(); // the owner is not connected any more
        await until(() => expect(b.got).toContainEqual({ type: 'room_denied', roomId: 'open', reason: 'deleted' }));
    });

    it('is found by the regular look too, which leaves everyone else alone', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(b, '1');
        await closeDeletedAccounts();
        expect([a.ws.readyState, b.ws.readyState]).toEqual([WebSocket.OPEN, WebSocket.OPEN]);
        gone.add('owner');
        await closeDeletedAccounts();
        expect(await closed(a)).toBe(1008);
        expect(b.ws.readyState).toBe(WebSocket.OPEN);
    });
});

describe('who is in the video call', () => {
    const presence = (inCall: boolean, roomId: string | number = '1') => ({ type: 'call_presence', roomId, inCall });
    const lists = (c: Client) => c.got.filter(m => m.type === 'call_people').map(m => m.people.map((p: any) => p.userId));
    const owner = { userId: 'owner', name: 'owner' }, friend = { userId: 'friend', name: 'friend' };
    async function inside(...names: string[]) {
        const all = [];
        for (const name of names) { const c = await connect(name); await join(c, '1'); all.push(c); }
        reset();
        return all as [Client, Client, Client];
    }

    it('tells everyone in the room, each with their own room key, and the sender once', async () => {
        const [a, b] = await inside('owner', 'friend');
        const named = await connect('third');
        await join(named, 'open');
        a.send(presence(true));
        await until(() => expect(withoutPings(b)).toEqual([{ type: 'call_people', roomId: '1', people: [owner] }]));
        await until(() => expect(named.got).toContainEqual({ type: 'call_people', roomId: 'open', people: [owner] }));
        b.send(presence(true));
        await until(() => expect(lists(a)).toEqual([['owner'], ['owner', 'friend']]));
        expect(a.got.at(-1)).toEqual({ type: 'call_people', roomId: '1', people: [owner, friend] });
        a.send(presence(false));
        await until(() => expect(lists(b).at(-1)).toEqual(['friend']));
        await settle(a);
        expect(lists(a)).toEqual([['owner'], ['owner', 'friend'], ['friend']]);
    });

    it('always answers the sender, and bothers nobody when nothing changed', async () => {
        const [a, b] = await inside('owner', 'friend');
        a.send(presence(true));
        await until(() => expect(lists(b)).toHaveLength(1));
        b.send(presence(false)); // how a page that just opened asks
        await until(() => expect(lists(b)).toEqual([['owner'], ['owner']]));
        a.send(presence(true));
        await until(() => expect(lists(a)).toEqual([['owner'], ['owner']]));
        await settle(a);
        expect(lists(b)).toHaveLength(2);
    });

    it('counts one person with two windows once, until the last one leaves', async () => {
        const [first, second, other] = await inside('owner', 'owner', 'friend');
        first.send(presence(true));
        await until(() => expect(lists(other)).toEqual([['owner']]));
        second.send(presence(true));
        await until(() => expect(lists(second)).toEqual([['owner'], ['owner']]));
        first.ws.close();
        await pause(100);
        await settle(other);
        expect(lists(other)).toEqual([['owner']]);
        second.ws.close();
        await until(() => expect(lists(other)).toEqual([['owner'], []]));
    });

    it('ends when someone leaves the room, and does not come back by joining again', async () => {
        const [a, b] = await inside('owner', 'friend');
        b.send(presence(true));
        await until(() => expect(lists(a)).toEqual([['friend']]));
        b.send({ type: 'leave_room', roomId: '1' });
        await until(() => expect(lists(a)).toEqual([['friend'], []]));
        await join(b, '1');
        a.send(presence(false));
        await until(() => expect(lists(a)).toEqual([['friend'], [], []]));
    });

    it('ends when someone is removed', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        c.send(presence(true, '2'));
        await until(() => expect(lists(o)).toEqual([['cand']]));
        rooms[1]!.members = [];
        o.send({ type: 'member_removed', roomId: '2', userId: 'cand' });
        await until(() => expect(lists(o)).toEqual([['cand'], []]));
        reset();
        c.send(presence(true, '2'));
        await settle(c);
        expect(lists(o).concat(lists(c))).toEqual([]);
    });

    it('stays inside the room', async () => {
        const [stranger] = await inside('stranger');
        const o = await connect('owner');
        await join(o, '2');
        stranger.send(presence(true, '2'));
        await settle(stranger);
        expect(lists(o).concat(lists(stranger))).toEqual([]);
        o.send(presence(true, '2'));
        await until(() => expect(lists(o)).toEqual([['owner']]));
        stranger.send(presence(false));
        await until(() => expect(lists(stranger)).toEqual([[]]));
    });
});

it('ignores the old voice messages of a browser that was not reloaded, and keeps it connected', async () => {
    const old = await connect('owner'), other = await connect('friend');
    await join(old, '1'); await join(other, '1');
    reset();
    for (const type of ['voice_query', 'voice_ready', 'voice_request', 'voice_left']) old.send({ type, roomId: '1' });
    old.send({ type: 'voice_accept', roomId: '1', targetUserId: 'friend' });
    old.send({ type: 'voice_signal', roomId: '1', targetUserId: 'friend', signal: { type: 'offer' } });
    old.send(draw('1'));
    await until(() => expect(other.got).toEqual([expect.objectContaining({ type: 'chat' })]));
    expect(withoutPings(old).map(m => m.type)).toEqual(['chat']);
    expect(old.ws.readyState).toBe(WebSocket.OPEN);
});

it('removing someone closes the room in all their windows', async () => {
    const o = await connect('owner'), a = await connect('cand'), b = await connect('cand');
    await join(o, '2'); await join(a, '2'); await join(b, 'secret');
    // Still a member, so nothing happens. A candidate cannot ask for it either.
    o.send({ type: 'member_removed', roomId: '2', userId: 'cand' });
    await settle(o);
    rooms[1]!.members = [];
    a.send({ type: 'member_removed', roomId: '2', userId: 'cand' });
    await settle(a);
    expect(a.got.concat(b.got).filter(m => m.type === 'room_denied')).toEqual([]);

    o.send({ type: 'member_removed', roomId: '2', userId: 'cand' });
    await until(() => expect(a.got).toContainEqual({ type: 'room_denied', roomId: '2', reason: 'denied' }));
    await until(() => expect(b.got).toContainEqual({ type: 'room_denied', roomId: 'secret', reason: 'denied' }));
    reset();
    a.send(draw('2'));
    o.send(draw('2', 'xyz'));
    await settle(a); await settle(o);
    expect(db.chat.create).toHaveBeenCalledTimes(1);
    expect(withoutPings(a)).toEqual([]);
});

it('a tab that closes while logging in does not replace the live one', async () => {
    const live = await connect('owner'), friend = await connect('friend');
    await join(live, '1'); await join(friend, '1');
    let finish!: () => void;
    db.user.upsert.mockImplementationOnce(() => new Promise<void>(r => { finish = r; }));
    // Long enough later for the user to be saved again, which is the slow part of logging in
    const later = Date.now() + 11 * 60_000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later);
    const dead = new WebSocket(`ws://localhost:${process.env.PORT}?token=owner`).on('error', () => {});
    await until(() => expect(finish).toBeDefined()).finally(() => clock.mockRestore());
    dead.terminate();
    await pause(100);
    finish();
    await pause(40);
    friend.send(draw('1'));
    await until(() => expect(live.got).toContainEqual(expect.objectContaining({ type: 'chat' })));
});

it('creates a room for an unknown name but not an unknown number', async () => {
    const a = await connect('owner');
    a.send({ type: 'join_room', roomId: '999' });
    await until(() => expect(a.got).toEqual([{ type: 'room_denied', roomId: '999', reason: 'missing' }]));
    expect(db.room.create).not.toHaveBeenCalled();
    await join(a, 'brand-new');
    expect(db.room.create).toHaveBeenCalledWith({ data: { slug: 'brand-new', adminId: 'owner', shareKey: expect.any(String), lastOpenedAt: expect.any(Date) } });
});

it('someone who only watches gets in despite a brief database error', async () => {
    const a = await connect('owner'), b = await connect('friend');
    await join(a, 1);
    db.room.findUnique.mockRejectedValueOnce(new Error('db down'));
    b.send({ type: 'join_room', roomId: 1 });
    await pause(500);
    await until(() => { a.send(draw(1)); expect(b.got.map(m => m.type)).toContain('chat'); });
});

it('says so when the room cannot be opened', async () => {
    const a = await connect('owner');
    for (let i = 0; i < 3; i++) db.room.findUnique.mockRejectedValueOnce(new Error('db down'));
    a.send({ type: 'join_room', roomId: 1 });
    await until(() => expect(a.got).toEqual([{ type: 'room_error', roomId: '1' }]));
});

it('refuses shapes that could not be erased or loaded, and keeps unknown shape fields', async () => {
    const a = await connect('owner');
    await join(a, '1');
    reset();
    for (const shapeId of ['%', 'a_c', '']) a.send({ type: 'delete_shape', roomId: '1', shapeId });
    a.send(draw('1', 'a_b'));
    a.send({ type: 'chat', roomId: '1', message: 'hello' });
    a.send({ type: 'chat', roomId: '1', message: 'null' });
    const shape = { id: 'abc', type: 'future', nested: { a: [1] } };
    a.send({ type: 'update_shape', roomId: '1', shape });
    await until(() => expect(db.chat.update).toHaveBeenCalled());
    expect(db.chat.deleteMany).not.toHaveBeenCalled();
    expect(db.chat.create).not.toHaveBeenCalled();
    expect(JSON.parse(db.chat.update.mock.calls[0]![0].data.message)).toEqual({ shape });
});

it('health answers anyone without the database, and nothing else is served over HTTP', async () => {
    const base = `http://localhost:${process.env.PORT}`;
    const res = await fetch(`${base}/health?from=bot`);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(await res.json()).toEqual({ status: 'ok' });
    expect((await fetch(`${base}/health`, { method: 'HEAD' })).status).toBe(200);
    expect((await fetch(`${base}/health`, { method: 'POST' })).status).toBe(426);
    expect((await fetch(`${base}/`)).status).toBe(426);
    expect(db.user.upsert).not.toHaveBeenCalled();
    expect(db.room.findUnique).not.toHaveBeenCalled();
});

it('survives a malformed frame', async () => {
    const bad = await connect('owner');
    bad.ws.on('error', () => {});
    (bad.ws as any)._socket.write(Buffer.from([0xff, 0x80, 0, 0, 0, 0]));
    await pause(100);
    await join(await connect('owner'), '1');
});

describe('before the login is checked', () => {
    const MiB = 1024 * 1024;
    let finish = () => {};
    beforeEach(() => { checking = new Promise(done => { finish = done; }); });
    afterEach(() => { finish(); checking = undefined; });

    /** Asks for a connection without waiting for the answer. `there` is the server's end of it. */
    async function knock(user: string) {
        const arrived = new Promise<Socket>(done => server.once('upgrade', (_, socket) => done(socket as Socket)));
        const here = net.connect(Number(process.env.PORT), 'localhost');
        let answer = '';
        here.on('data', d => { answer += d; }).on('error', () => {});
        here.write(`GET /?token=${user} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n`
            + 'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
        const there = await arrived;
        return { here, there, answer: () => answer.split('\r\n')[0] };
    }

    it('the connection is not open, and works normally afterwards', async () => {
        const opening = connect('owner');
        let opened = false;
        void opening.then(() => { opened = true; });
        await pause(200);
        expect(opened).toBe(false);
        heartbeat(); // a slow login is not taken for a dead connection
        heartbeat();
        finish();
        const c = await opening;
        await join(c, '1');
        heartbeat(); // from now on it has to answer, which it does
        await pause(100);
        heartbeat();
        await ping(c, '1');
    });

    it('what someone sends anyway is not taken in, and the login still gets its answer', async () => {
        const { here, there, answer } = await knock('expired');
        for (let i = 0; i < 40; i++) here.write(Buffer.alloc(MiB, 0x20));
        await pause(500);
        expect(there.bytesRead).toBeLessThan(MiB);
        finish();
        await until(() => expect(there.destroyed).toBe(true));
        expect(answer()).not.toContain('101');
        here.destroy();
    });

    it('a wrong login is answered with 401 at once', async () => {
        const { here, there, answer } = await knock('expired');
        const gone = new Promise(done => here.on('close', done));
        finish();
        await gone;
        expect(answer()).toBe('HTTP/1.1 401 Unauthorized');
        expect(there.destroyed).toBe(true);
        expect(db.user.upsert).not.toHaveBeenCalled();
    });

    it('a database that is down is answered with 503', async () => {
        db.user.upsert.mockRejectedValueOnce(new Error('down'));
        const { here, answer } = await knock('newcomer'); // someone known is not saved again for a while
        const gone = new Promise(done => here.on('close', done));
        finish();
        await gone;
        expect(answer()).toBe('HTTP/1.1 503 Service Unavailable');
    });

    it('a login that takes too long is answered with 503, and never opens', async () => {
        const limits = vi.spyOn(globalThis, 'setTimeout');
        const { here, answer } = await knock('owner');
        const giveUp = limits.mock.calls.find(([, ms]) => ms === 90_000)![0] as () => void;
        limits.mockRestore();
        const gone = new Promise(done => here.on('close', done));
        giveUp();
        await gone;
        finish();
        await pause();
        expect(answer()).toBe('HTTP/1.1 503 Service Unavailable');
        expect(wss.clients.size).toBe(0);
    });

    it.each([['closes', false], ['is cut off', true]])('someone who %s while they wait leaves nothing behind', async (_, cut) => {
        const { here } = await knock('owner');
        if (cut) here.resetAndDestroy(); else here.destroy();
        await pause(100);
        finish();
        await pause(100);
        expect(wss.clients.size).toBe(0);
        checking = undefined;
        const a = await connect('friend');
        await join(a, '1');
        expect(a.others.at(-1)).toBe(0);
    });
});

describe('the size of a message', () => {
    const picture = (bytes: number) => ({ id: 'pic', type: 'image', data: `data:image/svg+xml;base64,${Buffer.alloc(bytes, 7).toString('base64')}` });
    const closed = (c: Client) => new Promise<number>(done => { c.ws.on('close', done); });

    it('the largest picture reaches the others, as a new shape and as a changed one', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(b, '1');
        const shape = picture(MAX_PICTURE_BYTES);
        a.send({ type: 'chat', roomId: '1', message: JSON.stringify({ shape }) });
        a.send({ type: 'update_shape', roomId: '1', shape });
        // Longer than until: 64 MB takes a few seconds on a slow computer
        await vi.waitFor(() => expect(b.got.map(m => m.type)).toEqual(expect.arrayContaining(['chat', 'update_shape'])), { timeout: 25_000, interval: 50 });
        expect(a.ws.readyState).toBe(WebSocket.OPEN);
        // Not toEqual on the whole message: a failure would print 32 MB
        expect(JSON.parse(b.got.find(m => m.type === 'chat').message).shape.data.length).toBe(shape.data.length);
    }, 30_000);

    it('a message over the limit closes only the connection that sent it', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, '1'); await join(b, '1');
        const code = closed(b);
        b.ws.send(Buffer.alloc(MAX_MESSAGE_BYTES + 1, 0x20), () => { });
        expect(await code).toBe(1009);
        await ping(a, '1');
        await join(await connect('friend'), '1');
    }, 20_000);
});

describe('interview stage and timer', () => {
    let row: any;
    beforeEach(() => {
        row = { stage: 'CLARIFY', stageEndsAt: null, startedAt: null, endedAt: null, aiEnabled: false, aiPaused: false, revealedHints: 0, pausedSeconds: null };
        // Only the fields that were asked for, as the database does
        const pick = ({ select }: any) => Object.fromEntries(Object.keys(select).map(key => [key, row[key]]));
        db.interview.findUnique.mockImplementation(async (query: any) => row && pick(query));
        db.interview.update.mockImplementation(async (query: any) => { row = { ...row, ...query.data }; return pick(query); });
    });
    const states = (c: Client) => c.got.filter(m => m.type === 'interview_state');
    const stage = (name: string, minutes?: number) => ({ type: 'interview_stage', roomId: '2', stage: name, minutes });

    it('everyone sees the same stage and end time', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        o.send(stage('DIAGRAM', 15));
        await until(() => expect(states(c)).toHaveLength(1));
        await until(() => expect(states(o)).toEqual(states(c)));
        const s = states(c)[0];
        expect(s.stage).toBe('DIAGRAM');
        expect(Date.parse(s.stageEndsAt) - Date.parse(s.serverNow)).toBe(15 * 60_000);
        const started = s.startedAt;
        o.send(stage('DONE', 5));
        await until(() => expect(states(c)).toHaveLength(2));
        expect(states(c)[1]).toMatchObject({ stage: 'DONE', stageEndsAt: null, startedAt: started });
        expect(states(c)[1].endedAt).toBeTruthy();
    });

    it('pausing keeps the time that was left, and a second click changes nothing', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        const pauseTimer = (paused: boolean) => ({ type: 'interview_pause', roomId: '2', paused });
        o.send(pauseTimer(true)); // no timer yet
        o.send(stage('CODE', 10));
        await until(() => expect(states(c).at(-1)?.stage).toBe('CODE'));
        c.send(pauseTimer(true));
        await settle(c);
        expect(states(c).at(-1).pausedSeconds).toBeNull();

        o.send(pauseTimer(true));
        await until(() => expect(states(c).at(-1).stageEndsAt).toBeNull());
        const left = states(c).at(-1).pausedSeconds;
        expect(left).toBeGreaterThan(590);
        o.send(pauseTimer(true));
        await settle(o);
        expect(states(c).at(-1).pausedSeconds).toBe(left);

        o.send(pauseTimer(false));
        await until(() => expect(states(c).at(-1).pausedSeconds).toBeNull());
        const s = states(c).at(-1);
        expect(Date.parse(s.stageEndsAt) - Date.parse(s.serverNow)).toBe(left * 1000);

        o.send(pauseTimer(true));
        o.send(stage('EXTEND', 5));
        await until(() => expect(states(c).at(-1)).toMatchObject({ stage: 'EXTEND', pausedSeconds: null }));
    });

    it('finishing locks the work for the candidate only, and reopening unlocks it', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        o.send(stage('DONE'));
        await until(() => expect(states(c)).toHaveLength(1));
        c.send(draw('2')); // was on its way when the interviewer finished
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
        db.chat.create.mockClear();
        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockImplementation(() => now + 6000);
        const edits = [draw('2'), { type: 'update_shape', roomId: '2', shape: { id: 'abc' } }, { type: 'delete_shape', roomId: '2', shapeId: 'abc' }];
        edits.forEach(c.send);
        await settle(c);
        for (const f of [db.chat.create, db.chat.update, db.chat.deleteMany]) expect(f).not.toHaveBeenCalled();
        o.send(draw('2'));
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));

        o.send(stage('CODE', 5));
        await until(() => expect(states(c)).toHaveLength(2));
        c.send(draw('2'));
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(2));
        clock.mockRestore();
    });

    it('a cancelled interview does not start, and whoever pressed it is told', async () => {
        row.cancelledAt = new Date();
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        o.send(stage('CLARIFY', 5));
        await until(() => expect(states(o)).toHaveLength(1));
        expect(states(o)[0]).toMatchObject({ startedAt: null, stageEndsAt: null });
        await settle(c);
        expect(states(c)).toHaveLength(0);
        expect(db.interview.update).not.toHaveBeenCalled();
    });

    it('a candidate cannot read code that was prepared before the start', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        const sync = { type: 'code_sync', roomId: '2', stateVector: 'AA==' };
        const code = (x: Client) => x.got.filter(m => m.type.startsWith('code_'));
        o.send(sync); c.send(sync);
        await until(() => expect(code(o).length).toBeGreaterThan(0));
        await settle(c);
        expect(code(c)).toEqual([]);
        row.startedAt = new Date();
        c.send(sync);
        await until(() => expect(code(c).length).toBeGreaterThan(0));
    });

    it('a candidate cannot come back later than 15 minutes after the end, until it is opened again', async () => {
        Object.assign(row, { startedAt: new Date(0), endedAt: new Date(Date.now() - 16 * 60_000) });
        rooms[1]!.id = 78;
        const enter = async (user: string) => { const x = await connect(user); x.send({ type: 'join_room', roomId: 'secret' }); return x; };
        const c = await enter('cand');
        await until(() => expect(c.got).toEqual([{ type: 'room_denied', roomId: 'secret', reason: 'finished' }]));
        const o = await connect('owner');
        await join(o, 'secret');
        c.send({ ...draw('2'), roomId: 'secret' });
        c.send({ type: 'group_message', roomId: 'secret', message: 'let me in' });
        o.send({ ...draw('2'), roomId: 'secret' });
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
        await settle(c);
        expect(db.roomMessage.create).not.toHaveBeenCalledWith({ data: expect.objectContaining({ message: 'let me in' }) });
        expect(c.got.filter(m => m.type === 'chat')).toEqual([]);

        row.endedAt = null;
        row.stageEndsAt = new Date(Date.now() + 60_000);
        await join(await connect('cand'), 'secret');
    });

    it('a candidate who opens a finished interview cannot change it', async () => {
        Object.assign(row, { startedAt: new Date(0), endedAt: new Date(Date.now() - 60_000) });
        rooms[1]!.id = 77; // not a room another test finished
        const c = await connect('cand');
        await join(c, 'secret');
        c.send({ ...draw('2'), roomId: 'secret' });
        await settle(c);
        expect(db.chat.create).not.toHaveBeenCalled();
    });

    it('a candidate, or a guest in a link room, cannot change it', async () => {
        const c = await connect('cand'), g = await connect('stranger');
        await join(c, '2'); await join(g, '1');
        c.send(stage('DONE'));
        g.send({ ...stage('DONE'), roomId: '1' });
        await settle(c); await settle(g);
        expect(db.interview.update).not.toHaveBeenCalled();
    });

    it('a refresh from an interviewer reaches everyone, from a candidate only themselves', async () => {
        const o = await connect('owner'), c = await connect('cand');
        await join(o, '2'); await join(c, '2');
        c.send({ type: 'interview_refresh', roomId: '2' });
        await until(() => expect(states(c)).toHaveLength(1));
        expect(states(o)).toHaveLength(0);
        Object.assign(row, { aiEnabled: true, aiPaused: true });
        o.send({ type: 'interview_refresh', roomId: '2' });
        await until(() => expect(states(c).at(-1)).toMatchObject({ aiEnabled: true, aiPaused: true }));
        await until(() => expect(states(o)).toHaveLength(1));
    });

    it('does nothing in a room without an interview', async () => {
        row = null;
        const o = await connect('owner');
        await join(o, '1');
        o.send({ ...stage('CODE'), roomId: '1' });
        await settle(o);
        expect(db.interview.update).not.toHaveBeenCalled();
    });
});

describe('a board with a secret link', () => {
    const work = [
        draw('3'), { type: 'update_shape', roomId: '3', shape: { id: 'abc' } }, { type: 'delete_shape', roomId: '3', shapeId: 'abc' },
        { type: 'code_update', roomId: '3', update: 'AAA=' }
    ];
    const roles = (c: Client) => c.access.map(m => [m.role, m.canEdit]);

    it('tells everyone what they may do, and keeps strangers out', async () => {
        const o = await connect('owner'), e = await connect('ed'), v = await connect('vi'), s = await connect('stranger');
        await join(o, '3'); await join(e, 'shared'); await join(v, '3');
        expect([o, e, v].map(roles)).toEqual([[['OWNER', true]], [['EDITOR', true]], [['VIEWER', false]]]);
        expect(e.access[0]).toMatchObject({ roomId: 'shared', id: 3 });
        for (const key of ['3', 'shared']) s.send({ type: 'join_room', roomId: key });
        await until(() => expect(s.got.map(m => [m.type, m.reason])).toEqual([['room_denied', 'denied'], ['room_denied', 'denied']]));
    });

    it('someone who may only look changes nothing, but can chat, point and be in the call', async () => {
        const o = await connect('owner'), v = await connect('vi');
        await join(o, '3'); await join(v, '3');
        reset();
        for (const event of work) v.send(event);
        for (const event of [{ type: 'pointer', x: 1, y: 2 }, { type: 'laser_pointer', x: 1, y: 2 }, { type: 'call_presence', inCall: true }]) v.send({ roomId: '3', ...event });
        await ping(v, '3');
        await until(() => expect(withoutPings(o).map(m => m.type).sort()).toEqual(['call_people', 'laser_pointer', 'pointer']));
        for (const change of [db.chat.create, db.chat.deleteMany, db.chat.findFirst, db.chat.update]) expect(change).not.toHaveBeenCalled();
        o.send(draw('3'));
        await until(() => expect(v.got.some(m => m.type === 'chat')).toBe(true));
    });

    it('someone who may edit can', async () => {
        const e = await connect('ed');
        await join(e, '3');
        work.slice(0, 3).forEach(e.send);
        await until(() => { for (const change of [db.chat.create, db.chat.deleteMany, db.chat.update]) expect(change).toHaveBeenCalledTimes(1); });
    });

    it('a change by the owner counts at once in every window, with one question to the database', async () => {
        const o = await connect('owner'), e = await connect('ed'), e2 = await connect('ed'), v = await connect('vi');
        await join(o, '3'); await join(e, '3'); await join(e2, 'shared'); await join(v, '3');
        rooms[2]!.members[0]!.role = 'VIEWER'; rooms[2]!.members[1]!.role = 'EDITOR';
        // Only the owner may ask for it
        e.send({ type: 'sharing_changed', roomId: '3' }); await ping(e, '3'); await pause();
        expect(db.room.findMany).not.toHaveBeenCalled();
        o.send({ type: 'sharing_changed', roomId: '3' });
        await until(() => expect([e, e2, v].map(c => roles(c).at(-1))).toEqual([['VIEWER', false], ['VIEWER', false], ['EDITOR', true]]));
        expect(roles(o)).toHaveLength(1);
        expect(db.room.findMany).toHaveBeenCalledTimes(1);
        reset();
        e.send(draw('3')); v.send(draw('3', 'def')); await ping(e, '3'); await ping(v, '3');
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
        expect(db.chat.create.mock.calls[0]![0].data.userId).toBe('vi');
    });

    it('an older board that gets a secret link closes for people who never joined', async () => {
        const o = await connect('owner'), g = await connect('stranger');
        await join(o, '1'); await join(g, '1');
        expect(roles(g)).toEqual([['GUEST', true]]);
        rooms[0]!.shareKey = 'new';
        o.send({ type: 'sharing_changed', roomId: '1' });
        await until(() => expect(withoutPings(g)).toContainEqual({ type: 'room_denied', roomId: '1', reason: 'denied' }));
    });

    it('a new room gets a secret link', async () => {
        const o = await connect('owner');
        await join(o, 'brand-new');
        expect(db.room.create.mock.calls[0]![0].data.shareKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });
});

describe('two checks at the same time', () => {
    /** Holds the answers of the next checks. Each call of the result answers one, with what the room was then. */
    const hold = () => {
        const waiting: (() => void)[] = [];
        db.room.findMany.mockImplementation(({ where }: any) => {
            const rows = structuredClone(rooms.filter(r => where.id.in.includes(r.id)));
            return new Promise(done => waiting.push(() => done(rows)));
        });
        return waiting;
    };
    const editor = () => { rooms[2]!.members = [{ userId: 'vi', role: 'EDITOR' }]; };

    it.each([
        ['a removal', () => { rooms[2]!.members = []; }], ['a role that is what they had', () => { rooms[2]!.members = [{ userId: 'vi', role: 'VIEWER' }]; }]
    ])('the older answer does not undo %s, whichever comes first', async (_, change) => {
        for (const order of [[0, 1], [1, 0]]) {
            rooms[2]!.members = [{ userId: 'vi', role: 'VIEWER' }];
            const o = await connect('owner'), v = await connect('vi');
            await join(o, '3'); await join(v, '3');
            const answers = hold();
            editor();
            o.send({ type: 'sharing_changed', roomId: '3' });
            await until(() => expect(answers).toHaveLength(1));
            change();
            o.send({ type: 'sharing_changed', roomId: '3' });
            await until(() => expect(answers).toHaveLength(2));
            for (const i of order) { answers[i]!(); await pause(30); }
            db.chat.create.mockClear();
            v.send(draw('3'));
            await pause(80);
            expect(db.chat.create).not.toHaveBeenCalled();
        }
    });
});

it('a room open by its number and its name is still checked after one of them is left', async () => {
    const o = await connect('owner'), e = await connect('ed');
    await join(o, '3'); await join(e, '3'); await join(e, 'shared');
    e.send({ type: 'leave_room', roomId: 'shared' });
    await pause(80); // and then they send nothing more
    rooms[2]!.members = [];
    await ping(o, '3');
    await recheckBusyRooms();
    await until(() => expect(e.got).toContainEqual({ type: 'room_denied', roomId: '3', reason: 'denied' }));
});

describe('without a message from the browser', () => {
    it('someone who was removed loses a busy room, and a quiet one asks nothing', async () => {
        await recheckBusyRooms(); // what the tests before left
        const o = await connect('owner'), e = await connect('ed'), c = await connect('cand');
        await join(o, '3'); await join(e, '3'); await join(c, '2');
        await recheckBusyRooms();
        db.room.findMany.mockClear();
        rooms[2]!.members = []; rooms[1]!.members = [];
        await recheckBusyRooms();
        expect(db.room.findMany).not.toHaveBeenCalled();
        o.send(draw('3')); await ping(o, '3'); await ping(c, '2');
        await recheckBusyRooms();
        expect(db.room.findMany).toHaveBeenCalledTimes(1);
        await until(() => expect(e.got).toContainEqual({ type: 'room_denied', roomId: '3', reason: 'denied' }));
        await until(() => expect(c.got).toContainEqual({ type: 'room_denied', roomId: '2', reason: 'denied' }));
        reset();
        o.send(draw('3')); await ping(o, '3');
        expect(e.got).toEqual([]);
    });

    it('nobody loses a room because the database is down, and it is asked again', async () => {
        const e = await connect('ed');
        await join(e, '3');
        vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
        db.room.findMany.mockRejectedValueOnce(new Error('down'));
        await recheckBusyRooms();
        await ping(e, '3');
        db.room.findMany.mockClear();
        await recheckBusyRooms();
        expect(db.room.findMany).toHaveBeenCalledTimes(1);
        expect(e.got.filter(m => m.type === 'room_denied')).toEqual([]);
    });
});

describe('while the database is away', () => {
    const away = () => Object.assign(new Error('away'), { code: 'P1001' });
    const answers = (c: Client) => c.got.filter(m => m.type === 'saved' || m.type === 'save_failed');

    it('a drawing is saved a moment later, and nobody sees it before', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, 1); await join(b, 1);
        expect(a.access[0]).toMatchObject({ answers: true });
        reset();
        db.chat.create.mockRejectedValueOnce(away());
        // The second try looks first, because the first may have worked although its answer got lost
        db.chat.findFirst.mockResolvedValueOnce(null);
        a.send({ ...draw(1, 'late'), n: 7 });
        a.send({ type: 'update_shape', roomId: 1, shape: { id: 'late', x: 5 }, n: 8 });
        await until(() => expect(db.chat.create).toHaveBeenCalledTimes(1));
        expect(withoutPings(b)).toEqual([]);
        await until(() => expect(withoutPings(b).map(m => m.type)).toEqual(['chat', 'update_shape']));
        expect(db.chat.create).toHaveBeenCalledTimes(2);
        await until(() => expect(answers(a)).toEqual([{ type: 'saved', n: 7 }, { type: 'saved', n: 8 }]));
        expect(answers(b)).toEqual([]);
    });

    it('one that was saved, but whose answer got lost, is not saved twice', async () => {
        const a = await connect('owner');
        await join(a, 1);
        reset();
        db.chat.create.mockRejectedValueOnce(away());
        db.roomMessage.create.mockRejectedValueOnce(away());
        db.roomMessage.findFirst.mockResolvedValue({ id: 9 });
        a.send(draw(1)); // findFirst says that it is there
        a.send({ type: 'group_message', roomId: 1, message: 'hello' });
        await until(() => expect(a.got.map(m => m.type).sort()).toEqual(['chat', 'group_message']));
        expect(db.chat.create).toHaveBeenCalledTimes(1);
        expect(db.chat.update).not.toHaveBeenCalled();
        expect(db.roomMessage.create).toHaveBeenCalledTimes(1);
    });

    it('a browser that sends a shape again brings the newest version of it', async () => {
        const a = await connect('owner'), b = await connect('friend');
        await join(a, 1); await join(b, 1);
        reset();
        db.chat.update.mockResolvedValue({ id: 3, message: 'x' });
        a.send({ ...draw(1), n: 1, again: 5000 });
        await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'update_shape', shape: { id: 'abc', type: 'rect' } })));
        expect(db.chat.create).not.toHaveBeenCalled();
    });

    it('a browser is told what cannot be saved, and an older one hears nothing new', async () => {
        const a = await connect('vi'), o = await connect('owner');
        await join(a, 3); await join(o, 1);
        reset();
        a.send({ ...draw(3), n: 1 });
        await until(() => expect(answers(a)).toEqual([{ type: 'save_failed', n: 1, again: false }]));
        o.send({ type: 'delete_shape', roomId: 1, shapeId: '%', n: 2 });
        db.chat.create.mockRejectedValueOnce(new Error('something is wrong with it'));
        o.send({ ...draw(1), n: 3 });
        await until(() => expect(answers(o)).toEqual([{ type: 'save_failed', n: 2, again: false }, { type: 'save_failed', n: 3, again: false }]));
        o.send(draw(1));
        await settle(o);
        expect(answers(o)).toHaveLength(2);
    });

    it('someone who just comes in gets in when it is back', async () => {
        db.room.findUnique.mockRejectedValueOnce(away()).mockRejectedValueOnce(away()).mockRejectedValueOnce(away()).mockRejectedValueOnce(away());
        const a = await connect('owner');
        a.send({ type: 'join_room', roomId: 1 });
        await until(() => expect(a.access).toHaveLength(1));
        expect(a.got).toEqual([]);
    });
});

it('random messages from a stranger change nothing and end nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Without leave_room: after it, nothing would count for anybody
    const types = ['join_room', 'chat', 'update_shape', 'delete_shape', 'group_message', 'call_presence', 'laser_pointer', 'room_people',
        'pointer', 'interview_stage', 'interview_pause', 'member_removed', 'room_deleted', 'sharing_changed', 'interview_refresh', 'code_sync', 'code_update', 'code_awareness'];
    const text = fc.oneof(fc.string(), fc.base64String(), fc.constant(JSON.stringify({ shape: { id: 's1', type: 'rect' } })));
    const message = fc.record({
        type: fc.constantFrom(...types), roomId: fc.constant(3), message: text, shape: fc.constant({ id: 's1', type: 'rect' }), shapeId: fc.constant('s1'),
        n: fc.nat(), x: fc.integer(), y: fc.integer(), inCall: fc.boolean(), paused: fc.boolean(), stage: fc.constantFrom('CODE', 'DONE', 'x'),
        userId: fc.constantFrom('ed', 'owner'), update: text, stateVector: text
    }, { requiredKeys: ['type', 'roomId'] });
    const sent = fc.sample(fc.oneof({ arbitrary: message.map(m => JSON.stringify(m)), weight: 4 }, fc.json(), fc.string(), fc.uint8Array()), 400);
    try {
        const member = await connect('ed'), stranger = await connect('stranger');
        await join(member, 3);
        stranger.send({ type: 'join_room', roomId: 3 });
        await settle(stranger);
        member.got.length = 0;
        db.roomMessage.create.mockClear();
        for (const data of sent) stranger.ws.send(data);
        await settle(stranger);
        await pause(200);
        expect(stranger.closedWith).toBeUndefined();
        // They have no link to room 3: nothing of it was told or changed
        expect(member.got).toEqual([]);
        for (const write of [db.chat.create, db.chat.update, db.chat.deleteMany, db.interview.update]) expect(write).not.toHaveBeenCalled();
        expect(db.roomMessage.create.mock.calls.filter(([{ data }]) => data.roomId === 3)).toEqual([]);
        await ping(member, 3); // and it still works
    } catch (e) {
        throw new Error(`Sent: ${JSON.stringify(sent.map(String))}`, { cause: e });
    } finally {
        warn.mockRestore();
        error.mockRestore();
    }
});
