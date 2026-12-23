import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';

/** Edits made within this time are sent as one message. */
const UPDATE_BATCH_MS = 80;
const CURSOR_BATCH_MS = 120;
/** Ask again if the server has not answered, for example because the room was still being joined. */
const SYNC_RETRY_MS = 3000;
/** Dark enough for the white name label. The server only accepts hex colours. */
const CURSOR_COLORS = ['#c2410c', '#0f766e', '#7c3aed', '#be185d', '#1d4ed8', '#4d7c0f'];

/**
 * `offline`: edits are kept in this tab and sent once there is a connection again.
 * `too_large` and `invalid`: the server refused an edit, so nothing after it can be saved.
 */
export type CodeSyncStatus = 'connecting' | 'live' | 'offline' | 'too_large' | 'invalid';

function toBase64(bytes: Uint8Array): string {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}
const fromBase64 = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

/**
 * Keeps a room's code in step with the server over the room's existing WebSocket.
 * It belongs to the room, not to the socket: attach a new socket after a
 * reconnect and edits made in between are sent.
 */
export class CodeSync {
    readonly doc = new Y.Doc();
    readonly awareness = new Awareness(this.doc);
    status: CodeSyncStatus = 'connecting';
    /** True once the server's files have arrived at least once. */
    loaded = false;

    private socket: WebSocket | null = null;
    private pending: Uint8Array[] = [];
    private updateTimer?: ReturnType<typeof setTimeout>;
    private cursorTimer?: ReturnType<typeof setTimeout>;
    private retryTimer?: ReturnType<typeof setTimeout>;

    constructor(
        private readonly roomId: string,
        userName: string,
        private readonly onStatus: () => void = () => {}
    ) {
        this.setUserName(userName);
        this.doc.on('update', (update: Uint8Array, origin: unknown) => {
            if (origin === this) return;
            this.pending.push(update);
            this.updateTimer ??= setTimeout(this.flush, UPDATE_BATCH_MS);
        });
        this.awareness.on('update', (_: unknown, origin: unknown) => {
            if (origin === 'local') this.cursorTimer ??= setTimeout(this.sendCursor, CURSOR_BATCH_MS);
        });
    }

    setUserName(userName: string) {
        const color = CURSOR_COLORS[this.awareness.clientID % CURSOR_COLORS.length]!;
        const name = userName.trim().slice(0, 60) || 'Guest';
        this.awareness.setLocalStateField('user', { name, color, colorLight: `${color}55` });
    }

    attach(socket: WebSocket) {
        this.detach();
        this.socket = socket;
        // Not onmessage: the canvas owns that
        socket.addEventListener('message', this.handleMessage);
        socket.addEventListener('close', this.handleClose);
        socket.addEventListener('open', this.requestSync);
        if (socket.readyState === WebSocket.OPEN) this.requestSync();
        else if (socket.readyState === WebSocket.CONNECTING) this.setStatus('connecting');
        else this.handleClose();
    }

    detach() {
        const socket = this.socket;
        if (!socket) return;
        this.flush();
        socket.removeEventListener('message', this.handleMessage);
        socket.removeEventListener('close', this.handleClose);
        socket.removeEventListener('open', this.requestSync);
        this.socket = null;
        this.handleClose();
    }

    /** Sends waiting edits now. */
    flush = () => {
        clearTimeout(this.updateTimer);
        this.updateTimer = undefined;
        // While not live, keep them in the document only: the next sync sends the difference
        if (this.pending.length > 0 && this.status === 'live') {
            this.send({ type: 'code_update', update: toBase64(Y.mergeUpdates(this.pending)) });
        }
        this.pending = [];
    };

    destroy() {
        this.flush();
        if (this.status === 'live') {
            this.awareness.setLocalState(null);
            this.sendCursor();
        }
        this.detach();
        clearTimeout(this.updateTimer);
        this.doc.destroy(); // also destroys the awareness
        clearTimeout(this.cursorTimer);
    }

    private get stopped() {
        return this.status === 'too_large' || this.status === 'invalid';
    }

    private setStatus(status: CodeSyncStatus) {
        if (this.status === status || this.stopped) return;
        this.status = status;
        this.onStatus();
    }

    private send(message: Record<string, unknown>) {
        if (this.socket?.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ ...message, roomId: this.roomId }));
        }
    }

    private requestSync = () => {
        if (this.stopped) return;
        this.setStatus('connecting');
        this.send({ type: 'code_sync', stateVector: toBase64(Y.encodeStateVector(this.doc)) });
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(this.requestSync, SYNC_RETRY_MS);
    };

    private sendCursor = () => {
        clearTimeout(this.cursorTimer);
        this.cursorTimer = undefined;
        if (this.status !== 'live') return;
        this.send({
            type: 'code_awareness',
            update: toBase64(encodeAwarenessUpdate(this.awareness, [this.awareness.clientID]))
        });
    };

    private handleClose = () => {
        clearTimeout(this.retryTimer);
        const others = [...this.awareness.getStates().keys()].filter(id => id !== this.awareness.clientID);
        removeAwarenessStates(this.awareness, others, this);
        // Otherwise cursors that have not moved are ignored as old news after a reconnect
        for (const id of [...this.awareness.meta.keys()]) if (id !== this.awareness.clientID) this.awareness.meta.delete(id);
        this.setStatus('offline');
    };

    private handleMessage = (event: MessageEvent) => {
        if (typeof event.data !== 'string' || !event.data.includes('"code_')) return; // cheap skip for drawing traffic
        try {
            const message = JSON.parse(event.data);
            if (String(message.roomId) !== this.roomId || this.stopped) return;
            switch (message.type) {
                case 'code_sync': {
                    Y.applyUpdate(this.doc, fromBase64(message.update), this);
                    for (const update of message.awareness) applyAwarenessUpdate(this.awareness, fromBase64(update), this);
                    clearTimeout(this.retryTimer);
                    // Everything typed so far that the server lacks, including edits still waiting in `pending`
                    this.pending = [];
                    const missing = Y.encodeStateAsUpdate(this.doc, fromBase64(message.stateVector));
                    if (missing.length > 2) this.send({ type: 'code_update', update: toBase64(missing) });
                    this.loaded = true;
                    this.setStatus('live');
                    // Others were told we left, so they ignore our state unless its clock moves on
                    this.awareness.setLocalState(this.awareness.getLocalState());
                    this.sendCursor();
                    return;
                }
                case 'code_update':
                    Y.applyUpdate(this.doc, fromBase64(message.update), this);
                    return;
                case 'code_awareness':
                    applyAwarenessUpdate(this.awareness, fromBase64(message.update), this);
                    return;
                case 'code_error':
                    if (message.reason === 'unavailable') {
                        this.setStatus('connecting');
                        clearTimeout(this.retryTimer);
                        this.retryTimer = setTimeout(this.requestSync, SYNC_RETRY_MS);
                    } else {
                        clearTimeout(this.retryTimer);
                        this.setStatus(message.reason === 'too_large' ? 'too_large' : 'invalid');
                    }
            }
        } catch (error) {
            console.error('Ignored a code message:', error);
        }
    };
}
