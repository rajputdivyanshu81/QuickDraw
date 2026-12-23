import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { ClientMessageSchema } from '@repo/common/types';
import { CodeSync } from './code-sync';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

/** A socket whose other end is a Yjs document on the "server". The real server is tested in ws-backend. */
class FakeSocket extends EventTarget {
    readyState: number = WebSocket.OPEN;
    sent: any[] = [];
    answering = true;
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
            awareness: []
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
