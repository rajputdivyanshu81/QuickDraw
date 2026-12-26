// The few bytes of Yjs that somebody needs who only types at the end of a file. The library itself cannot be loaded
// here: k6 knows no packages. checks.test.mjs compares this with the real one.

const STRING = 4, HAS_LEFT = 0x80, HAS_RIGHT = 0x40;

class Writer {
    bytes = [];
    byte(value) {
        this.bytes.push(value);
        return this;
    }
    number(value) {
        // Not >>>: the ids are larger than 31 bits
        for (; value > 127; value = Math.floor(value / 128)) this.bytes.push(value % 128 + 128);
        this.bytes.push(value);
        return this;
    }
    /** ASCII only. */
    text(value) {
        this.number(value.length);
        for (let i = 0; i < value.length; i++) this.bytes.push(value.charCodeAt(i));
        return this;
    }
    done() { return new Uint8Array(this.bytes); }
}

class Reader {
    at = 0;
    constructor(bytes) { this.bytes = bytes; }
    byte() { return this.bytes[this.at++]; }
    number() {
        let value = 0;
        for (let scale = 1; ; scale *= 128) {
            const byte = this.bytes[this.at++];
            if (byte === undefined) throw new Error('The code ends in the middle');
            value += byte % 128 * scale;
            if (byte < 128) return value;
        }
    }
    text() {
        const length = this.number(), from = this.at;
        this.at += length;
        return String.fromCharCode(...this.bytes.subarray(from, this.at));
    }
}

export const newClientId = () => Math.floor(Math.random() * 2 ** 32);

/** `left`: the letter before it, as [client, clock]. */
export const typed = (client, clock, [leftClient, leftClock], text) => new Writer()
    .number(1).number(1).number(client).number(clock)
    .byte(STRING | HAS_LEFT).number(leftClient).number(leftClock).text(text)
    .number(0).done();

/** What an update brings: `{ client, from, to }`. Only for text that was typed with `typed`. */
export function whatIsIn(update) {
    const reader = new Reader(update), parts = [];
    for (let clients = reader.number(); clients > 0; clients--) {
        const count = reader.number(), client = reader.number(), from = reader.number();
        let to = from;
        for (let i = 0; i < count; i++) {
            const info = reader.byte();
            if ((info & 31) !== STRING || !(info & HAS_LEFT)) throw new Error(`Code of a kind that nobody here writes: ${info}`);
            reader.number(); reader.number();
            if (info & HAS_RIGHT) { reader.number(); reader.number(); }
            to += reader.text().length;
        }
        parts.push({ client, from, to });
    }
    return parts;
}

/** How much of each client somebody has: Map of client to clock. */
export function readStateVector(bytes) {
    const reader = new Reader(bytes), known = new Map();
    for (let i = reader.number(); i > 0; i--) known.set(reader.number(), reader.number());
    return known;
}

export function writeStateVector(known) {
    const writer = new Writer().number(known.size);
    for (const [client, clock] of known) writer.number(client).number(clock);
    return writer.done();
}

/** A cursor behind a letter, as the editor of the site sends it. */
export function cursor(client, clock, name, [letterClient, letterClock]) {
    // The text of the starter file. The server builds it the same way each time, so its id is always this.
    const place = { type: { client: 1, clock: 4 }, tname: null, item: { client: letterClient, clock: letterClock }, assoc: 0 };
    const state = { user: { name, color: '#0f766e', colorLight: '#0f766e55' }, cursor: { anchor: place, head: place } };
    return new Writer().number(1).number(client).number(clock).text(JSON.stringify(state)).done();
}
