// One person with the board open: the connection to the drawing server, as lib/room-socket.ts of the site keeps it.
import { b64decode, b64encode } from 'k6/encoding';
import { WebSocket } from 'k6/websockets';
import { between, sleep } from './settings.js';
import { STABLE_MS, SYNC_RETRY_MS, retryDelay } from './habits.js';
import { backMs, codeRefused, cutOff, joinMs, joinsFailed } from './results.js';
import { cursor, newClientId, readStateVector, typed, whatIsIn, writeStateVector } from './yjs.js';

const fromBase64 = text => new Uint8Array(b64decode(text));
const toBase64 = bytes => b64encode(bytes.buffer);

/** Sent again after a lost connection, as on the site. Pointers and cursors are too old by then. */
const KEEP = ['chat', 'update_shape', 'delete_shape'];

export class Person {
    /** Connected, so changes go out at once. The site does not wait for the answer of the room either. */
    live = false;
    /** Another number for each connection */
    connection = 0;
    /** The server let them into the room. */
    inside = false;
    /** Everybody else in the room, as the server says. The site sends no pointer when it is 0. */
    others = 0;
    kept = [];
    /** Copies in a row that took no connection. */
    refused = 0;

    /** `opened(person)`: they are in. `heard(person, message)` gets the messages about the board, `heardCode(person, update)` those about the code. */
    constructor({ login, urls, roomId, usesCode, opened, heard, heardCode, gone, tag }) {
        Object.assign(this, { login, urls, roomId, usesCode, opened, heard, heardCode, gone, tag });
    }

    /** Which copy they are on. A balancer in front hides that. */
    get copy() { return this.urls.length > 1 ? this.first % this.urls.length : null; }

    /** Opens the page of the board. `first`: the number of the copy that a balancer would choose. */
    come(first) {
        this.first = first;
        this.wanted = true;
        this.attempts = 0;
        this.lostAt = 0;
        this.visited = false;
        if (this.usesCode) this.code = { client: newClientId(), clock: 0, text: '', cursors: 0, known: new Map(), live: false };
        this.connect();
    }

    /** Closes the page. */
    leave() {
        this.wanted = false;
        clearTimeout(this.retry);
        this.stopCode();
        const socket = this.socket;
        this.socket = null;
        this.live = false;
        if (this.inside) this.ended();
        socket?.close();
    }

    ended() {
        this.inside = false;
        this.others = 0;
        this.gone(this);
    }

    connect() {
        const started = Date.now();
        const socket = new WebSocket(`${this.urls[this.first % this.urls.length]}?token=${this.login.token}`, null, { tags: { name: 'drawing server' } });
        this.socket = socket;
        let answered = false, opened = false;
        const answer = ok => {
            if (answered) return;
            answered = true;
            joinsFailed.add(!ok, this.tag());
        };
        // Neither yes nor no. The servers give a login 90 seconds, but nobody waits that long.
        const patience = setTimeout(() => { answer(false); socket.close(); }, 30_000);

        socket.onopen = () => {
            if (this.socket !== socket) return;
            opened = this.live = true;
            this.connection++;
            this.refused = 0;
            this.write({ type: 'join_room' });
            // What was done while there was no connection
            const kept = this.kept;
            this.kept = [];
            for (const { message, sent } of kept) { sent(); this.write(message); }
            this.write({ type: 'room_people' });
            this.write({ type: 'call_presence', inCall: false });
            if (this.usesCode) this.askForCode();
            this.stable = setTimeout(() => { this.attempts = 0; }, STABLE_MS);
        };
        socket.onmessage = ({ data }) => {
            if (this.socket !== socket) return;
            // Most messages are pointers and cursors. To read them all would keep k6 busy, so only marked ones are read.
            if (data.startsWith('{"type":"code_awareness"') || (data.startsWith('{"type":"pointer"') && !data.includes('"y":-1,'))) return;
            const message = JSON.parse(data);
            switch (message.type) {
                case 'room_access':
                    if (this.inside) return;
                    clearTimeout(patience);
                    answer(true);
                    this.inside = true;
                    joinMs.add(Date.now() - started, this.tag());
                    if (this.lostAt) backMs.add(Date.now() - this.lostAt, this.tag());
                    this.lostAt = 0;
                    this.opened(this);
                    return;
                case 'room_people': this.others = message.others; return;
                case 'room_denied':
                case 'room_error':
                    console.error(`Not let into the room: ${message.type} ${message.reason ?? ''}`);
                    answer(false);
                    return;
                case 'code_sync': return this.gotCode(message);
                case 'code_update': return this.heardCode(this, whatIsIn(fromBase64(message.update)));
                case 'code_error':
                    if (message.reason !== 'unavailable') codeRefused.add(1);
                    this.stopCode();
                    this.codeRetry = setTimeout(() => this.askForCode(), SYNC_RETRY_MS);
                    return;
                default: this.heard(this, message);
            }
        };
        socket.onerror = () => {};
        socket.onclose = ({ code }) => {
            clearTimeout(patience);
            clearTimeout(this.stable);
            if (this.socket !== socket) return;
            this.socket = null;
            this.live = false;
            this.stopCode();
            this.first++;
            // A balancer sends nobody to a copy that is gone, so with several addresses the next one gets its turn.
            // Only when all of them say no, nobody could get in.
            if (this.wanted && !this.inside && !answered && !opened && ++this.refused < this.urls.length) return this.connect();
            this.refused = 0;
            answer(false);
            if (this.inside) {
                cutOff.add(1, { code: String(code) });
                this.lostAt = Date.now();
                this.ended();
            }
            if (!this.wanted) return;
            this.retry = setTimeout(() => this.connect(), retryDelay(this.attempts++));
        };
    }

    write(message) {
        this.socket.send(JSON.stringify({ ...message, roomId: this.roomId }));
    }

    /** `sent` is called when it really goes out, which is later when there is no connection. */
    send(message, sent = () => {}) {
        if (this.live) { sent(); this.write(message); }
        else if (KEEP.includes(message.type)) this.kept.push({ message, sent });
    }

    // ---- The code editor ----

    askForCode() {
        clearTimeout(this.codeRetry);
        if (this.socket?.readyState !== WebSocket.OPEN) return;
        this.write({ type: 'code_sync', stateVector: toBase64(writeStateVector(this.code.known)) });
        this.codeRetry = setTimeout(() => this.askForCode(), SYNC_RETRY_MS);
    }

    stopCode() {
        clearTimeout(this.codeRetry);
        if (this.code) this.code.live = false;
    }

    gotCode({ stateVector }) {
        clearTimeout(this.codeRetry);
        const { code } = this, server = readStateVector(fromBase64(stateVector));
        const saved = server.get(code.client) ?? 0;
        if (!code.start) code.start = [1, server.get(1) - 1]; // behind the last letter of the starter file
        code.known = server;
        // What the server does not have goes again, as Yjs does it
        if (saved < code.clock) this.writeCode(saved);
        code.known.set(code.client, code.clock);
        code.live = true;
        this.onCode?.(this, server);
    }

    writeCode(from) {
        const { code } = this;
        const left = from ? [code.client, from - 1] : code.start;
        this.write({ type: 'code_update', update: toBase64(typed(code.client, from, left, code.text.slice(from))) });
    }

    /** Types some letters. False when the editor is not ready. */
    type(text) {
        const { code } = this;
        if (!this.inside || !code?.live) return false;
        const from = code.clock;
        code.text += text;
        code.clock += text.length;
        code.known.set(code.client, code.clock);
        this.writeCode(from);
        this.write({ type: 'code_awareness', update: toBase64(cursor(code.client, ++code.cursors, 'Load Tester', [code.client, code.clock - 1])) });
        return true;
    }
}

/** Waits until all of them are inside, or the time is over. */
export async function untilInside(people, limitMs) {
    for (const end = Date.now() + limitMs; Date.now() < end && !people.every(person => person.inside);) await sleep(between(100, 300));
    return people.every(person => person.inside);
}
