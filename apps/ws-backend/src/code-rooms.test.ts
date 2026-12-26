import { createConnection } from 'node:net';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness';
import { MAX_CODE_BYTES } from '@repo/common/types';

const db = vi.hoisted(() => {
    process.env.PORT = String(26000 + Math.floor(Math.random() * 3000));
    return {
        user: { upsert: vi.fn() },
        room: { findUnique: vi.fn(), create: vi.fn(), updateMany: async () => ({ count: 1 }) },
        chat: { create: vi.fn() },
        interview: { findUnique: vi.fn() },
        codeDocument: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() }
    };
});
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => ({ sub: t, name: t }) }));

const { server, wss, shutdown, codeRooms } = await import('./index');
const { CodeRooms } = await import('./code-rooms');

const saved = new Map<number, { state: Uint8Array; updatedAt: Date }>();
let saveTime = 0;
const open: WebSocket[] = [];
const pause = (ms = 80) => new Promise(r => setTimeout(r, ms));
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
const waitFor = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 10 });
const waitFor20 = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 50 });

beforeEach(() => {
    vi.clearAllMocks();
    saved.clear();
    saveTime = 0;
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        await pause(10);
        const isPrivate = where.id === 2;
        const isMember = select.members.where.userId === 'cand';
        return { id: where.id, adminId: 'owner', visibility: isPrivate ? 'PRIVATE' : 'LINK', shareKey: null, members: isPrivate && isMember ? [{ role: 'CANDIDATE' }] : [] };
    });
    db.codeDocument.findUnique.mockImplementation(async ({ where }: any) => {
        await pause(20); // slow enough for a second joiner to arrive during the load
        return saved.get(where.roomId) ?? null;
    });
    db.codeDocument.create.mockImplementation(async ({ data }: any) => {
        await pause(saveTime);
        if (saved.has(data.roomId)) throw Object.assign(new Error('exists'), { code: 'P2002' });
        saved.set(data.roomId, data);
    });
    db.codeDocument.updateMany.mockImplementation(async ({ where, data }: any) => {
        await pause(saveTime);
        if (saved.get(where.roomId)?.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
        saved.set(where.roomId, data);
        return { count: 1 };
    });
});
/** Everyone leaves and every room is saved and forgotten, as after a server restart. */
async function everyoneLeaves() {
    open.splice(0).forEach(w => w.terminate());
    // Not a fixed pause: on a busy computer a late save would still land in the next test
    await waitFor(() => expect([wss.clients.size, codeRooms.openCount]).toEqual([0, 0]));
}
afterEach(everyoneLeaves);
afterAll(() => shutdown());

/** What the browser does, without the batching: a Yjs document kept in step over the socket. */
async function join(user: string, roomId = '1', doc = new Y.Doc()) {
    const ws = new WebSocket(`ws://localhost:${process.env.PORT}?token=${user}`);
    open.push(ws);
    const got: any[] = [];
    const send = (m: unknown) => ws.send(JSON.stringify(m));
    ws.on('message', data => {
        const m = JSON.parse(data.toString());
        got.push(m);
        if (m.type === 'code_sync') {
            Y.applyUpdate(doc, bytes(m.update), 'remote');
            send({ type: 'code_update', roomId, update: b64(Y.encodeStateAsUpdate(doc, bytes(m.stateVector))) });
        } else if (m.type === 'code_update') Y.applyUpdate(doc, bytes(m.update), 'remote');
    });
    doc.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin !== 'remote' && ws.readyState === WebSocket.OPEN) send({ type: 'code_update', roomId, update: b64(update) });
    });
    await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad); });
    const sync = () => send({ type: 'code_sync', roomId, stateVector: b64(Y.encodeStateVector(doc)) });
    send({ type: 'join_room', roomId });
    sync();
    const errors = () => got.filter(m => m.type === 'code_error').map(m => m.reason);
    return { ws, doc, got, send, sync, errors, synced: () => waitFor(() => expect(got.some(m => m.type === 'code_sync')).toBe(true)) };
}
const filesOf = (doc: Y.Doc) => [...doc.getMap<Y.Map<any>>('files').values()];
const textOf = (doc: Y.Doc): Y.Text => filesOf(doc)[0]!.get('text');
const savedDoc = (roomId = 1) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, saved.get(roomId)!.state);
    return doc;
};
function addFile(doc: Y.Doc, id: string, text: string) {
    const file = new Y.Map<unknown>(Object.entries({ name: `${id}.py`, language: 'python', createdAt: 5, text: new Y.Text(text) }));
    doc.getMap('files').set(id, file);
}

it('two people typing at once in the same place keep all their work', async () => {
    const a = await join('owner'), b = await join('friend');
    await a.synced(); await b.synced();
    for (let i = 0; i < 20; i++) {
        textOf(a.doc).insert(0, 'a');
        textOf(b.doc).insert(0, 'b');
        if (i % 5 === 0) await pause(5);
    }
    addFile(a.doc, 'extra', 'print(1)');
    await waitFor(() => {
        const text = textOf(a.doc).toString();
        expect(text).toBe(textOf(b.doc).toString());
        expect(text.match(/^[ab]+/)![0].replace(/a/g, '')).toHaveLength(20);
        expect(text.match(/^[ab]+/)![0]).toHaveLength(40);
        expect(filesOf(b.doc)).toHaveLength(2);
    });
});

it('two people opening an empty room together get one starter file', async () => {
    const [a, b] = await Promise.all([join('owner'), join('friend')]);
    await a.synced(); await b.synced();
    expect(db.codeDocument.findUnique).toHaveBeenCalledTimes(1);
    for (const { doc } of [a, b]) {
        expect(filesOf(doc)).toHaveLength(1);
        expect(textOf(doc).toString().match(/class Main/g)).toHaveLength(1);
    }
});

it('a crash before the first save still leaves one starter file', async () => {
    db.codeDocument.create.mockRejectedValue(new Error('crashed'));
    const servers = [new CodeRooms(db as any), new CodeRooms(db as any)];
    const doc = new Y.Doc();
    for (const server of servers) {
        const ws = { readyState: 1, send: (m: string) => { const d = JSON.parse(m); if (d.update) Y.applyUpdate(doc, bytes(d.update)); } };
        await server.sync(ws as any, 7, '7', b64(Y.encodeStateVector(doc)));
        server.update(ws as any, 7, '7', b64(Y.encodeStateAsUpdate(doc)));
    }
    expect(filesOf(doc)).toHaveLength(1);
    expect(textOf(doc).toString().match(/class Main/g)).toHaveLength(1);
    db.codeDocument.create.mockResolvedValue({});
    for (const server of servers) await server.flush(); // so no retry runs into the next tests
});

it('saves when the last person leaves, frees the room, and loads it again', async () => {
    const a = await join('owner');
    await a.synced();
    textOf(a.doc).insert(0, '// kept\n');
    await pause();
    expect(saved.size).toBe(0); // still waiting for a pause in typing
    await everyoneLeaves();
    expect(textOf(savedDoc()).toString()).toMatch(/^\/\/ kept\n/);

    const b = await join('friend');
    await b.synced();
    expect(db.codeDocument.findUnique).toHaveBeenCalledTimes(2); // really reloaded
    expect(textOf(b.doc).toString()).toBe(textOf(a.doc).toString());
    expect(filesOf(b.doc)).toHaveLength(1);
});

it('deleted starter files do not come back', async () => {
    const a = await join('owner');
    await a.synced();
    a.doc.getMap('files').delete('starter');
    await pause();
    await everyoneLeaves();
    const b = await join('owner');
    await b.synced();
    expect(filesOf(b.doc)).toHaveLength(0);
});

it('saves while people are still in the room', async () => {
    const a = await join('owner');
    await a.synced();
    textOf(a.doc).insert(0, 'x');
    await waitFor(() => expect(textOf(savedDoc()).toString()).toMatch(/^x/));
    expect(db.codeDocument.create).toHaveBeenCalledTimes(1);
});

it('someone who comes back during the last save sees the newest text, and nothing is lost', async () => {
    saveTime = 100;
    const a = await join('owner');
    await a.synced();
    textOf(a.doc).insert(0, 'first ');
    await pause();
    a.ws.terminate();
    await pause(30); // the save is running now
    const b = await join('friend');
    await b.synced();
    expect(textOf(b.doc).toString()).toMatch(/^first /);
    textOf(b.doc).insert(0, 'second ');
    await pause();
    await everyoneLeaves();
    await waitFor(() => expect(textOf(savedDoc()).toString()).toMatch(/^second first /));
});

it('typing done while disconnected arrives after reconnecting', async () => {
    const a = await join('owner'), b = await join('friend');
    await a.synced(); await b.synced();
    b.ws.terminate();
    await pause();
    textOf(b.doc).insert(0, 'offline ');
    textOf(a.doc).insert(0, 'online ');
    const again = await join('friend', '1', b.doc);
    await again.synced();
    await waitFor(() => {
        expect(textOf(a.doc).toString()).toContain('offline ');
        expect(textOf(a.doc).toString()).toBe(textOf(b.doc).toString());
    });
});

it('keeps rooms apart', async () => {
    const a = await join('owner', '1'), b = await join('friend', '3');
    await a.synced(); await b.synced();
    textOf(a.doc).insert(0, 'one ');
    textOf(b.doc).insert(0, 'three ');
    await pause();
    await everyoneLeaves();
    expect(textOf(savedDoc(1)).toString()).toMatch(/^one import/);
    expect(textOf(savedDoc(3)).toString()).toMatch(/^three import/);
});

it('an older tab of the same user keeps receiving edits, and closing it is noticed', async () => {
    const old = await join('owner');
    await old.synced();
    const tab = await join('owner');
    await tab.synced();
    textOf(tab.doc).insert(0, 'new tab ');
    await waitFor(() => expect(textOf(old.doc).toString()).toMatch(/^new tab /));
    tab.ws.terminate();
    old.ws.terminate();
    await waitFor(() => expect(saved.size).toBe(1));
});

it('outsiders receive nothing and change nothing', async () => {
    const c = await join('cand', '2'), s = await join('stranger', '2');
    await c.synced();
    await pause();
    s.sync();
    const theirs = new Y.Doc();
    addFile(theirs, 'evil', 'x');
    s.send({ type: 'code_update', roomId: '2', update: b64(Y.encodeStateAsUpdate(theirs)) });
    const awareness = new Awareness(theirs);
    s.send({ type: 'code_awareness', roomId: '2', update: b64(encodeAwarenessUpdate(awareness, [theirs.clientID])) });
    awareness.destroy();
    textOf(c.doc).insert(0, 'private');
    await pause();
    expect(s.got).toEqual([{ type: 'room_denied', roomId: '2', reason: 'denied' }]);
    expect(filesOf(c.doc)).toHaveLength(1);
    expect(c.got.some(m => m.type === 'code_awareness')).toBe(false);
});

it('a candidate can read the code of a finished interview but not change it', async () => {
    db.interview.findUnique.mockResolvedValueOnce({ startedAt: new Date(0), stageEndsAt: null, endedAt: new Date(Date.now() - 60_000) });
    const c = await join('cand', '2'), o = await join('owner', '2');
    await c.synced(); await o.synced();
    const before = textOf(o.doc).toString();
    textOf(c.doc).insert(0, 'late ');
    await pause();
    expect(textOf(o.doc).toString()).toBe(before);
    textOf(o.doc).insert(0, 'still open ');
    await waitFor(() => expect(textOf(c.doc).toString()).toContain('still open '));
});

it('stops sending after leave_room and refuses edits until the next sync', async () => {
    const a = await join('owner'), b = await join('friend');
    await a.synced(); await b.synced();
    b.send({ type: 'leave_room', roomId: '1' });
    await pause();
    const before = b.got.length;
    textOf(a.doc).insert(0, 'later ');
    textOf(b.doc).insert(0, 'gone ');
    await pause();
    expect(b.got).toHaveLength(before);
    expect(textOf(a.doc).toString()).toMatch(/^later /);
    expect(textOf(a.doc).toString()).not.toContain('gone');
});

/** Valid encoding, wrong content: what a hostile member could send. */
function foreign(change: (doc: Y.Doc) => void) {
    const doc = new Y.Doc();
    change(doc);
    return Y.encodeStateAsUpdate(doc);
}
const good = foreign(d => addFile(d, 'ok', 'fine'));
const gap = (() => {
    const doc = new Y.Doc();
    addFile(doc, 'x', '1');
    const before = Y.encodeStateVector(doc);
    addFile(doc, 'y', '2');
    return Y.encodeStateAsUpdate(doc, before);
})();
it.each([
    ['not base64', '%%%', 'invalid'],
    ['base64 of the wrong length', 'AAA', 'invalid'],
    ['random bytes', b64(new Uint8Array([9, 200, 14, 77, 3, 255, 255, 1])), 'invalid'],
    ['a cut-off update', b64(good.slice(0, good.length - 6)), 'invalid'],
    ['valid edits followed by a broken delete list', b64(new Uint8Array([...good.slice(0, -1), 5, 1])), 'invalid'],
    ['a file that is not a map', b64(foreign(d => d.getMap('files').set('x', 'text'))), 'invalid'],
    ['a file with an unknown language', b64(foreign(d => {
        addFile(d, 'x', '');
        (d.getMap('files').get('x') as Y.Map<unknown>).set('language', 'cobol');
    })), 'invalid'],
    ['data outside the file list', b64(foreign(d => d.getArray('junk').push([1]))), 'invalid'],
    ['an edit based on edits we never got', b64(gap), 'unavailable'],
    ['an update over the size limit', b64(new Uint8Array(MAX_CODE_BYTES + 3)), 'too_large']
])('refuses %s and carries on', async (_, update, reason) => {
    const a = await join('owner'), b = await join('friend');
    await a.synced(); await b.synced();
    const before = textOf(a.doc).toString();
    b.send({ type: 'code_update', roomId: '1', update });
    await waitFor(() => expect(b.errors()).toEqual([reason]));
    expect(textOf(a.doc).toString()).toBe(before);
    expect(filesOf(a.doc)).toHaveLength(1);

    textOf(b.doc).insert(0, 'still works ');
    await waitFor(() => expect(textOf(a.doc).toString()).toBe(`still works ${before}`));
    await everyoneLeaves();
    expect(textOf(savedDoc()).toString()).toBe(`still works ${before}`);
    expect(filesOf(savedDoc())).toHaveLength(1);
});

it('refuses edits that add up to more than the limit, but still lets text be deleted', async () => {
    const a = await join('owner');
    await a.synced();
    addFile(a.doc, 'big', 'x'.repeat(MAX_CODE_BYTES * 0.7));
    await pause(150);
    expect(a.errors()).toEqual([]);
    const b = await join('friend');
    await b.synced();
    addFile(b.doc, 'big2', 'y'.repeat(MAX_CODE_BYTES * 0.7));
    await waitFor(() => expect(b.errors()).toEqual(['too_large']));
    a.doc.getMap('files').delete('big');
    await pause(150);
    expect(a.errors()).toEqual([]);
    await everyoneLeaves();
    expect(filesOf(savedDoc())).toHaveLength(1);
});

it('a broken code_sync or a broken frame does not stop the server', async () => {
    const a = await join('owner');
    await a.synced();
    a.send({ type: 'code_sync', roomId: '1', stateVector: b64(new Uint8Array([255, 255, 255])) });
    await waitFor(() => expect(a.errors()).toEqual(['invalid']));
    const raw = createConnection(Number(process.env.PORT), 'localhost');
    raw.write('GET /?token=x HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n');
    await pause();
    raw.write(Buffer.from([0xff, 0xff, 0xff, 0xff]));
    await pause();
    raw.destroy();
    const b = await join('friend');
    await b.synced();
});

it('never overwrites stored code it could not read, and recovers', async () => {
    const stored = { state: new Uint8Array([1, 2, 3]), updatedAt: new Date() };
    saved.set(1, stored);
    const a = await join('owner');
    await waitFor(() => expect(a.errors()).toEqual(['unavailable']));
    db.codeDocument.findUnique.mockRejectedValueOnce(new Error('db down'));
    a.sync();
    await waitFor(() => expect(a.errors()).toHaveLength(2));
    expect(saved.get(1)).toBe(stored);
    expect(db.codeDocument.create).not.toHaveBeenCalled();

    saved.set(1, { state: good, updatedAt: new Date() });
    a.sync();
    await a.synced();
    expect(textOf(a.doc).toString()).toBe('fine');
});

it('tries again after a failed save', async () => {
    db.codeDocument.create.mockRejectedValueOnce(new Error('db down'));
    const a = await join('owner');
    await a.synced();
    a.ws.terminate();
    await waitFor(() => expect(db.codeDocument.create).toHaveBeenCalledTimes(1));
    expect(saved.size).toBe(0);
    await waitFor20(() => expect(saved.size).toBe(1));
});

it('two servers holding the same room merge instead of overwriting', async () => {
    const doc = new Y.Doc();
    const servers = [new CodeRooms(db as any), new CodeRooms(db as any)];
    const tabs = servers.map(() => ({ readyState: 1, send: () => {} }) as any);
    saved.set(1, { state: good, updatedAt: new Date() });
    Y.applyUpdate(doc, good);
    for (const [i, server] of servers.entries()) await server.sync(tabs[i], 1, '1', b64(Y.encodeStateVector(doc)));
    for (const [i, server] of servers.entries()) {
        const mine = new Y.Doc();
        Y.applyUpdate(mine, good);
        textOf(mine).insert(0, `server${i} `);
        server.update(tabs[i], 1, '1', b64(Y.encodeStateAsUpdate(mine)));
        await server.flush();
    }
    expect(textOf(savedDoc()).toString()).toContain('server0 ');
    expect(textOf(savedDoc()).toString()).toContain('server1 ');
    for (const [i, server] of servers.entries()) {
        server.leave(tabs[i]);
        await waitFor(() => expect(server.openCount).toBe(0)); // memory is freed
    }
});

const user = { name: 'Friend', color: '#112233', colorLight: '#11223344' };
it('shows cursors to others and to late joiners, and removes them on leaving', async () => {
    const a = await join('owner'), b = await join('friend');
    await a.synced(); await b.synced();
    const theirs = new Awareness(b.doc), mine = new Awareness(a.doc);
    const position = JSON.parse(JSON.stringify(Y.createRelativePositionFromTypeIndex(textOf(b.doc), 3)));
    const say = (state: any) => {
        theirs.setLocalState(state);
        b.send({ type: 'code_awareness', roomId: '1', update: b64(encodeAwarenessUpdate(theirs, [theirs.clientID])) });
    };
    const cursors = () => a.got.filter(m => m.type === 'code_awareness');
    say({ user: { ...user, color: 'red;background:url(//evil)' }, cursor: null });
    say({ user, cursor: { anchor: { type: 'nonsense' }, head: position } });
    say({ user, cursor: { anchor: {}, head: {} } });
    await pause();
    expect(cursors()).toEqual([]);

    say({ user, cursor: { anchor: position, head: position } });
    await waitFor(() => expect(cursors()).toHaveLength(1));
    applyAwarenessUpdate(mine, bytes(cursors()[0].update), null);
    expect(mine.getStates().get(b.doc.clientID)).toMatchObject({ user });

    const late = await join('late');
    await late.synced();
    expect(late.got.find(m => m.type === 'code_sync').awareness).toHaveLength(1);

    b.ws.terminate();
    await waitFor(() => expect(cursors()).toHaveLength(2));
    applyAwarenessUpdate(mine, bytes(cursors()[1].update), null);
    expect(mine.getStates().has(b.doc.clientID)).toBe(false);
    theirs.destroy(); mine.destroy();
});

/** Two servers with one database. The first can be killed: then it saves and says nothing more. */
function twoServers() {
    const alive = [true, true];
    const rooms: InstanceType<typeof CodeRooms>[] = [0, 1].map(me => new CodeRooms({
        codeDocument: new Proxy(db.codeDocument, { get: (all: any, name) => alive[me] ? all[name] : () => new Promise(() => {}) })
    } as any, (roomId, message) => { if (alive[me]) queueMicrotask(() => { if (alive[1 - me]) rooms[1 - me]!.fromOtherServer(roomId, message as any); }); }));
    return { rooms, kill: (me: number) => { alive[me] = false; } };
}
const windowOf = () => { const got: any[] = []; return { got, ws: { readyState: WebSocket.OPEN, send: (t: string) => got.push(JSON.parse(t)) } as unknown as WebSocket }; };
const nothing = b64(Y.encodeStateVector(new Y.Doc()));

it('an edit is saved by another server if the one that got it dies before that', async () => {
    const { rooms: [a, b], kill } = twoServers();
    const typing = windowOf(), watching = windowOf();
    await a!.sync(typing.ws, 7, '7', nothing);
    await b!.sync(watching.ws, 7, '7', nothing);
    await a!.flush(); await b!.flush(); // both made the starter file. From here on the second has nothing of its own to save.
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bytes(typing.got[0].update));
    const before = Y.encodeStateVector(doc);
    textOf(doc).insert(0, 'only copy ');
    a!.update(typing.ws, 7, '7', b64(Y.encodeStateAsUpdate(doc, before)));
    await waitFor(() => expect(watching.got.some(m => m.type === 'code_update')).toBe(true));
    kill(0);
    b!.leave(watching.ws);
    await pause();
    expect(b!.openCount).toBe(1); // not forgotten yet
    expect(textOf(savedDoc(7)).toString()).not.toMatch(/^only copy /);
    await waitFor20(() => expect(textOf(savedDoc(7)).toString()).toMatch(/^only copy /));
    await waitFor(() => expect(b!.openCount).toBe(0));
}, 25_000);

it('and not saved twice when that server did save it', async () => {
    const { rooms: [a, b] } = twoServers();
    const typing = windowOf(), watching = windowOf();
    await a!.sync(typing.ws, 8, '8', nothing);
    await b!.sync(watching.ws, 8, '8', nothing);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bytes(typing.got[0].update));
    const before = Y.encodeStateVector(doc);
    textOf(doc).delete(0, 3);
    a!.update(typing.ws, 8, '8', b64(Y.encodeStateAsUpdate(doc, before)));
    await waitFor(() => expect(textOf(savedDoc(8)).toString()).toBe(textOf(doc).toString()));
    await a!.flush(); await b!.flush();
    const saves = db.codeDocument.updateMany.mock.calls.length;
    a!.leave(typing.ws); b!.leave(watching.ws);
    await waitFor20(() => expect(b!.openCount).toBe(0));
    expect(db.codeDocument.updateMany.mock.calls.length).toBe(saves);
}, 25_000);

// Last: it closes the server
it('saves everything on shutdown', async () => {
    const a = await join('owner', '1'), b = await join('friend', '3');
    await a.synced(); await b.synced();
    textOf(a.doc).insert(0, 'bye ');
    await pause();
    expect(saved.size).toBe(0);
    // Someone whose login is still being checked is not connected yet, but must not stay behind either
    db.user.upsert.mockReturnValueOnce(new Promise(() => {}));
    const waiting = new WebSocket(`ws://localhost:${process.env.PORT}?token=slow-login`);
    const gone = new Promise(done => waiting.on('error', done));
    await waitFor(() => expect(db.user.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'slow-login' }) })));
    await shutdown();
    await gone;
    expect(textOf(savedDoc(1)).toString()).toMatch(/^bye /);
    expect(saved.has(3)).toBe(true);
    expect(server.listening).toBe(false);
});
