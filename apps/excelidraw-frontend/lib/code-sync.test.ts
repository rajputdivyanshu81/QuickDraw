// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { ClientMessageSchema } from '@repo/common/types';
import { CodeSync } from './code-sync';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

/** A socket whose other end is a Yjs document on the "server". The real server is tested in ws-backend. */
class FakeSocket extends EventTarget {
    readyState: number = WebSocket.OPEN;
    sent: any[] = [];
    answering = true;
    cursors: string[] = [];
    constructor(readonly server: Y.Doc) { super(); }
    send(data: string) {
        const message = JSON.parse(data);
        expect(ClientMessageSchema.safeParse(message).success).toBe(true); // the server would accept it
        this.sent.push(message);
        if (message.type === 'code_update') Y.applyUpdate(this.server, bytes(message.update));
        if (message.type === 'code_sync' && this.answering) this.reply({
            type: 'code_sync',
            update: b64(Y.encodeStateAsUpdate(this.server, bytes(message.stateVector))),
            stateVector: b64(Y.encodeStateVector(this.server)),
            awareness: this.cursors
        });
    }
    reply(message: Record<string, unknown>, roomId = '1') {
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ roomId, ...message }) }));
    }
    close() {
        this.readyState = WebSocket.CLOSED;
        this.dispatchEvent(new Event('close'));
    }
    updates = () => this.sent.filter(m => m.type === 'code_update');
}
let server: Y.Doc, sync: CodeSync;
const connect = () => {
    const socket = new FakeSocket(server);
    sync.attach(socket as unknown as WebSocket);
    return socket;
};
const text = (doc: Y.Doc) => doc.getText('t');

beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    server = new Y.Doc();
    text(server).insert(0, 'start');
    sync = new CodeSync('1', 'Tester');
});
afterEach(() => { sync.destroy(); vi.useRealTimers(); });

it('sends a burst of edits as one message', () => {
    const socket = connect();
    expect(text(sync.doc).toString()).toBe('start');
    for (const letter of 'abcdef') text(sync.doc).insert(0, letter);
    expect(socket.updates()).toHaveLength(0);
    vi.advanceTimersByTime(100);
    expect(socket.updates()).toHaveLength(1);
    expect(text(server).toString()).toBe('fedcbastart');
});

it('sends edits made while offline through the next socket, and never sends other people\'s edits back', () => {
    connect().close();
    expect(sync.status).toBe('offline');
    text(sync.doc).insert(0, 'offline ');
    vi.advanceTimersByTime(1000);
    text(server).insert(0, 'theirs ');
    const socket = connect();
    expect(sync.status).toBe('live');
    expect(text(server).toString()).toBe(text(sync.doc).toString());
    expect(text(server).toString()).toContain('offline ');

    const count = socket.updates().length;
    const before = Y.encodeStateVector(server);
    text(server).insert(0, 'more ');
    socket.reply({ type: 'code_update', update: b64(Y.encodeStateAsUpdate(server, before)) });
    vi.advanceTimersByTime(1000);
    expect(text(sync.doc).toString()).toMatch(/^more /);
    expect(socket.updates()).toHaveLength(count);
});

it('cursors that did not move are visible again on both sides after a reconnect', () => {
    const other = new Awareness(new Y.Doc());
    other.setLocalState({ user: { name: 'Other' } });
    const theirCursor = b64(encodeAwarenessUpdate(other, [other.clientID]));
    const lastCursor = (s: FakeSocket) => bytes(s.sent.filter(m => m.type === 'code_awareness').at(-1).update);
    const mine = sync.awareness.clientID;

    const first = connect();
    first.reply({ type: 'code_awareness', update: theirCursor });
    applyAwarenessUpdate(other, lastCursor(first), null);
    first.close();
    expect(sync.awareness.getStates().has(other.clientID)).toBe(false);
    removeAwarenessStates(other, [mine], null); // the server told them we left

    const second = new FakeSocket(server);
    second.cursors = [theirCursor];
    sync.attach(second as unknown as WebSocket);
    expect(sync.awareness.getStates().has(other.clientID)).toBe(true);
    applyAwarenessUpdate(other, lastCursor(second), null);
    expect(other.getStates().has(mine)).toBe(true);
    other.destroy();
});

it('asks again until the server answers', () => {
    const socket = new FakeSocket(server);
    socket.answering = false;
    sync.attach(socket as unknown as WebSocket);
    text(sync.doc).insert(0, 'early ');
    vi.advanceTimersByTime(3500);
    expect(socket.sent.filter(m => m.type === 'code_sync')).toHaveLength(2);
    expect(sync.status).toBe('connecting');
    socket.answering = true;
    vi.advanceTimersByTime(3000);
    expect(sync.status).toBe('live');
    expect(text(server).toString()).toContain('early ');
});

it('syncs again when the server has forgotten the room, and stops when an edit was refused', () => {
    const socket = connect();
    socket.reply({ type: 'code_error', reason: 'unavailable' });
    text(sync.doc).insert(0, 'kept ');
    vi.advanceTimersByTime(3500);
    expect(sync.status).toBe('live');
    expect(text(server).toString()).toContain('kept ');

    socket.reply({ type: 'code_error', reason: 'too_large' });
    expect(sync.status).toBe('too_large');
    const count = socket.sent.length;
    text(sync.doc).insert(0, 'refused ');
    vi.advanceTimersByTime(20000);
    expect(socket.sent).toHaveLength(count);
});

it('ignores other rooms, drawing messages and broken data', () => {
    const socket = connect();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const other = new Y.Doc();
    text(other).insert(0, 'other room');
    socket.reply({ type: 'code_update', update: b64(Y.encodeStateAsUpdate(other)) }, '2');
    socket.reply({ type: 'chat', message: 'x' });
    expect(errors).not.toHaveBeenCalled();
    socket.reply({ type: 'code_update', update: 'AAAA/' });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(text(sync.doc).toString()).toBe('start');
    errors.mockRestore();
});

it('sends what is waiting and says goodbye when closed', () => {
    const socket = connect();
    text(sync.doc).insert(0, 'last ');
    sync.destroy();
    expect(text(server).toString()).toBe('last start');
    expect(socket.sent.at(-1).type).toBe('code_awareness');
    const count = socket.sent.length;
    vi.advanceTimersByTime(60000);
    expect(socket.sent).toHaveLength(count);
    sync = new CodeSync('1', 'Tester'); // for afterEach
});

const KEPT = 'quickdraw:unsent-code:me:1';
/** Opens the room as a practice page does. */
function practise() {
    sync.destroy();
    sync = new CodeSync('1', 'Tester', undefined, 'me');
    return connect();
}

it('practice keeps edits made offline when the page is left, and joins them with newer code', () => {
    practise().close();
    text(sync.doc).insert(5, ' offline');
    vi.advanceTimersByTime(100);
    expect(localStorage.getItem(KEPT)).not.toBeNull();
    // Typed just before leaving, so not even waiting to be sent
    text(sync.doc).delete(0, 5);
    text(sync.doc).insert(0, 'my');
    sync.destroy();
    expect(text(server).toString()).toBe('start');
    text(server).insert(0, 'newer ');

    sync = new CodeSync('1', 'Tester', undefined, 'me');
    connect();
    expect(text(sync.doc).toString()).toBe('newer my offline');
    expect(text(server).toString()).toBe('newer my offline');
    expect(localStorage.getItem(KEPT)).toBeNull();
    // Old edits that come back once more change nothing
    sync.destroy();
    practise();
    expect(text(server).toString()).toBe('newer my offline');
});

it('practice finds what an older version kept, once', () => {
    practise().close();
    text(sync.doc).insert(5, ' old');
    vi.advanceTimersByTime(100);
    sync.destroy();
    localStorage.setItem('quickdraw:unsent-code:1', localStorage.getItem(KEPT)!);
    localStorage.removeItem(KEPT);
    practise();
    expect(text(server).toString()).toBe('start old');
    expect(localStorage).toHaveLength(0);
});

it('practice keeps nothing after the account was deleted in another window', () => {
    const socket = practise();
    text(sync.doc).insert(0, 'mine ');
    socket.reply({ type: 'room_denied', reason: 'account' });
    socket.close();
    text(sync.doc).insert(0, 'more ');
    sync.leave();
    sync.destroy();
    expect(localStorage).toHaveLength(0);
});

it('practice keeps what was sent into a connection that was already dead', () => {
    const socket = practise();
    socket.send = () => { };
    text(sync.doc).insert(0, 'lost ');
    vi.advanceTimersByTime(100);
    expect(localStorage.length).toBe(0);
    sync.leave();
    expect(localStorage.length).toBe(1);
    practise();
    expect(text(server).toString()).toBe('lost start');
});

it('two windows that are offline keep the edits of both', () => {
    practise().close();
    const other = new CodeSync('1', 'Other window', undefined, 'me');
    const socket = new FakeSocket(server);
    other.attach(socket as unknown as WebSocket);
    socket.close();
    text(sync.doc).insert(0, 'one ');
    text(other.doc).insert(5, ' two');
    sync.destroy();
    other.destroy();
    practise();
    expect(text(server).toString()).toBe('one start two');
});

it('keeps nothing without an edit, in a shared room, or after the server refused the code', () => {
    practise().close();
    sync.destroy();
    expect(localStorage.length).toBe(0);

    sync = new CodeSync('1', 'Tester');
    connect().close();
    text(sync.doc).insert(0, 'shared ');
    sync.destroy();
    expect(localStorage.length).toBe(0);

    const socket = practise();
    text(sync.doc).insert(0, 'too long ');
    socket.reply({ type: 'code_error', reason: 'too_large' });
    socket.close();
    sync.destroy();
    expect(localStorage.length).toBe(0);
});

it('unreadable kept edits do not stop the room from opening', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => { });
    localStorage.setItem(KEPT, 'AAAA/');
    practise();
    expect([sync.status, text(sync.doc).toString()]).toEqual(['live', 'start']);
    errors.mockRestore();
});
