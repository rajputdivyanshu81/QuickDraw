// One virtual user of k6 is a whole room with everybody in it. Virtual users cannot talk to each other. Like this,
// one clock measures sending and receiving, and one list knows what everybody should have got.
import { ask } from './ask.js';
import { between, sleep } from './settings.js';
import { CODE_ROOM, CROWD, CROWD_CALM, EDIT_MS, FULL_BOARD, LETTER_MS, MOVE_MS, POINTER_MS, REST_MS, THINK_MS, TYPE_MS } from './habits.js';
import { Person, untilInside } from './person.js';
import {
    codeArrived, codeDoubled, codeLost, codeMs, editMs, editsArrived, editsDoubled, editsInFlight, editsLost,
    k6LateMs, pointerMs, pointersLost, roomsChecked, roomsNotChecked
} from './results.js';

/** Later than this, nobody waits for a change any more. */
export const LOST_MS = 10_000;
const POINTER_LOST_MS = 2_000;
/** Every so many pointers of somebody, one is measured. All of them would fill the memory of k6. */
const MEASURED_POINTER = 40;

const pick = list => list[Math.floor(Math.random() * list.length)];
const newShapeId = () => Math.random().toString(36).substring(2, 11).padEnd(9, '0');
/** The place of a shape says which version of it this is: no two moves in a room go to the same x. */
const placeOf = shape => (shape.points ? shape.points[0].x : shape.x);

function newShape(x) {
    const id = newShapeId(), color = '#ffffff';
    const kind = Math.random();
    if (kind < 0.4) return { id, type: 'pencil', color, points: Array.from({ length: 60 }, (_, i) => ({ x: x + i * 4, y: 200 + Math.round(40 * Math.sin(i / 5)) })) };
    if (kind < 0.8) return { id, type: 'rect', color, x, y: 100, width: 160, height: 90, label: 'Service' };
    return { id, type: 'text', color, x, y: 100, text: 'Orders go to the queue' };
}

export class Room {
    /** What should be on the board: id of the shape to the shape. */
    board = new Map();
    /** Shapes with a change under way. Nobody else touches them, so the end is always clear. */
    busy = new Set();
    /** Changes on their way: `{ at, by, connection, waiting: Set of people, tag }` */
    changes = new Map();
    pointers = new Map();
    /** Letters on their way: `{ at, by, to, tag }` */
    letters = [];
    nextX = 1;
    acting = false;

    constructor({ number, logins, wsUrls, tag }) {
        Object.assign(this, { logins, wsUrls, tag });
        this.calm = logins.length > CROWD ? CROWD_CALM : 1;
        this.usesCode = this.calm === 1 && number % CODE_ROOM === 0;
    }

    // ---- Making the board, as the site does ----

    async ask(method, path, login, body) {
        const name = path.replace(/\d+/g, ':id').replace(/\?.*/, '');
        const answer = await ask(method, path, { login, name, body, tags: this.tag() });
        if (!answer.ok) throw new Error(`${method} ${name} answered ${answer.status}`);
        return answer.body;
    }

    /** The first person makes the board, and the others come in through its link. */
    async make() {
        const [owner, ...guests] = this.logins;
        const { roomId } = await this.ask('POST', '/room', owner, { name: `load-${Math.random().toString(36).slice(2, 12)}` });
        if (!roomId) throw new Error('The board was not made');
        const { key } = await this.ask('GET', `/rooms/${roomId}/sharing`, owner);
        for (const guest of guests) await this.ask('POST', `/rooms/${roomId}/join`, guest, { key });
        this.roomId = String(roomId);
        this.people = this.logins.map(login => new Person({
            login, urls: this.wsUrls, roomId: this.roomId, usesCode: this.usesCode, tag: this.tag,
            opened: person => void this.readBoard(person.login).catch(() => {}), // requests_failed counts it
            heard: (person, message) => this.heard(person, message),
            heardCode: (person, parts) => parts.forEach(part => this.heardCode(person, part)),
            gone: person => this.gone(person)
        }));
        for (const person of this.people) person.onCode = (who, server) => this.codeOf(who, server);
    }

    // ---- What arrives ----

    pathOf(from, to) {
        if (from === to) return { path: 'own' };
        if (from.copy === null) return { path: 'any' };
        return { path: from.copy === to.copy ? 'same' : 'across' };
    }

    heard(person, message) {
        if (message.type === 'pointer') return this.heardPointer(person, message);
        const key = message.type === 'chat' ? ((shape) => `add ${shape.id}`)(JSON.parse(message.message).shape)
            : message.type === 'update_shape' ? `move ${message.shape.id} ${placeOf(message.shape)}`
                : message.type === 'delete_shape' ? `delete ${message.shapeId}` : null;
        if (!key) return;
        if (person.got.has(key)) return editsDoubled.add(1);
        person.got.add(key);
        const change = this.changes.get(key);
        if (!change?.waiting.delete(person)) return;
        const path = this.pathOf(change.by, person);
        editMs.add(Date.now() - change.at, { ...change.tag, ...path });
        editsArrived.add(1, { ...change.tag, ...path });
        if (!change.waiting.size) this.finish(key, change);
    }

    heardPointer(person, { userId, x }) {
        const pointer = this.pointers.get(`${userId} ${x}`);
        if (!pointer?.waiting.delete(person)) return;
        pointerMs.add(Date.now() - pointer.at, { ...pointer.tag, ...this.pathOf(pointer.by, person) });
        pointersLost.add(false);
    }

    /** Letters come in order. After a hole, Yjs shows nothing of what follows, so a hole is a loss. */
    heardCode(person, { client, from, to }) {
        const known = person.code.known.get(client) ?? 0;
        if (to <= known) return codeDoubled.add(1);
        if (from > known) return; // the last look counts it
        person.code.known.set(client, to);
        for (const letters of this.letters) {
            if (letters.client !== client || letters.to <= known || letters.to > to || !letters.waiting.delete(person)) continue;
            const path = this.pathOf(letters.by, person);
            codeMs.add(Date.now() - letters.at, { ...letters.tag, ...path });
            codeArrived.add(1, path);
        }
    }

    gone(person) {
        // They read the whole board again when they are back. Until then nothing can be said about these.
        for (const [key, change] of this.changes) {
            if (change.waiting.delete(person)) editsInFlight.add(1);
            if (change.at && !change.waiting.size) this.finish(key, change);
        }
        for (const pointer of this.pointers.values()) pointer.waiting.delete(person);
        for (const letters of this.letters) letters.waiting.delete(person);
        person.got = new Set();
    }

    finish(key, change) {
        this.changes.delete(key);
        this.busy.delete(change.shapeId);
    }

    /** Once a second: what did not come in time is lost, if both people were connected all the time. */
    look() {
        const now = Date.now();
        for (const [key, change] of this.changes) {
            if (!change.at || now - change.at < LOST_MS) continue;
            const connected = change.by.live && change.by.connection === change.connection;
            if (connected) for (const person of change.waiting) editsLost.add(1, { ...change.tag, ...this.pathOf(change.by, person), why: 'not_arrived' });
            else editsInFlight.add(change.waiting.size);
            this.finish(key, change);
        }
        for (const [key, pointer] of this.pointers) {
            if (now - pointer.at < POINTER_LOST_MS) continue;
            for (let i = pointer.waiting.size; i > 0; i--) pointersLost.add(true);
            this.pointers.delete(key);
        }
        this.letters = this.letters.filter(letters => letters.waiting.size && now - letters.at < LOST_MS);
    }

    // ---- What they do ----

    /** Those who should get it now. Not from what the server says: when it is wrong about that, this has to notice. */
    inside = () => new Set(this.people.filter(person => person.inside));

    change(person, message, key, shapeId) {
        const change = { by: person, shapeId, waiting: new Set(), tag: {} };
        this.changes.set(key, change);
        this.busy.add(shapeId);
        person.send(message, () => {
            // Those who come in later read it from the board
            Object.assign(change, { at: Date.now(), connection: person.connection, waiting: this.inside(), tag: this.tag() });
        });
    }

    edit(person) {
        const free = [...this.board.keys()].filter(id => !this.busy.has(id));
        const what = Math.random(), full = this.board.size >= FULL_BOARD;
        if (!free.length || (!full && what < 0.6)) {
            const shape = newShape(this.nextX++);
            this.board.set(shape.id, shape);
            this.change(person, { type: 'chat', message: JSON.stringify({ shape }) }, `add ${shape.id}`, shape.id);
            return;
        }
        const id = pick(free);
        if (what < 0.9 && !(full && what < 0.6)) {
            const x = this.nextX++, old = this.board.get(id);
            const shape = old.points ? { ...old, points: old.points.map((point, i) => ({ ...point, x: x + i * 4 })) } : { ...old, x };
            this.board.set(id, shape);
            this.change(person, { type: 'update_shape', shape }, `move ${id} ${x}`, id);
            return;
        }
        this.board.delete(id);
        this.change(person, { type: 'delete_shape', shapeId: id }, `delete ${id}`, id);
    }

    movePointer(person) {
        if (!person.inside || !person.others) return;
        const x = person.pointers = (person.pointers ?? 0) + 1;
        const measured = x % MEASURED_POINTER === 0;
        if (measured) {
            const waiting = this.inside();
            waiting.delete(person);
            this.pointers.set(`${person.login.id} ${x}`, { by: person, at: Date.now(), waiting, tag: this.tag() });
        }
        person.send({ type: 'pointer', x, y: measured ? -1 : 300 });
    }

    typeCode(person) {
        const at = Date.now();
        if (!person.type('a')) return;
        const waiting = new Set(this.people.filter(other => other !== person && other.inside && other.code.live));
        this.letters.push({ at, by: person, client: person.code.client, to: person.code.clock, waiting, tag: this.tag() });
    }

    /** Like sleep, but ends with the visit. */
    async pause(ms) {
        for (const end = Date.now() + ms; this.acting && Date.now() < end;) await sleep(Math.min(500, end - Date.now()));
    }

    /** Does `work` every `every` ms for a while, then rests, and so on. */
    async inBursts(work, every, busy, rest) {
        while (this.acting) {
            await this.pause(between(...rest) * this.calm);
            for (const end = Date.now() + between(...busy); this.acting && Date.now() < end;) {
                work();
                await sleep(every);
            }
        }
    }

    async edits(person) {
        while (this.acting) {
            await this.pause(between(...EDIT_MS) * this.calm);
            if (this.acting && person.wanted) this.edit(person);
        }
    }

    // ---- One visit ----

    async visit(howLong) {
        if (!this.roomId) await this.make();
        this.acting = true;
        const end = Date.now() + howLong;
        const looks = setInterval(() => this.look(), 1_000);
        let last = Date.now();
        // When k6 itself is late, the machine it runs on is too small, and all other times are too long
        const late = setInterval(() => { k6LateMs.add(Math.max(0, Date.now() - last - 250)); last = Date.now(); }, 250);
        // Another copy each time, so that a new one gets people too. In turn, so that a room is on several.
        const first = Math.floor(Math.random() * this.wsUrls.length);
        try {
            const work = this.people.map(async (person, i) => {
                person.got = new Set();
                await sleep(between(0, Math.min(3_000, howLong / 5)));
                person.come(first + i);
                await untilInside([person], 30_000);
                const jobs = [this.edits(person), this.inBursts(() => this.movePointer(person), POINTER_MS, MOVE_MS, REST_MS)];
                if (this.usesCode) jobs.push(this.inBursts(() => this.typeCode(person), LETTER_MS, TYPE_MS, THINK_MS));
                await Promise.all(jobs);
            });
            // Somebody closes the page in the middle and opens it again
            await sleep(howLong / 2);
            const someone = pick(this.people);
            // First what they did has to arrive: closing the page at once is another story
            if (someone.inside && ![...this.changes.values()].some(change => change.by === someone)) {
                this.keepCode(someone);
                someone.leave();
                await sleep(between(1_000, 3_000));
                someone.come(Math.floor(Math.random() * this.wsUrls.length));
            }
            await sleep(end - Date.now());
            this.acting = false;
            await Promise.all(work);
            await this.settle();
        } finally {
            this.acting = false;
            clearInterval(looks);
            clearInterval(late);
            this.people.forEach(person => person.leave());
            this.changes.clear();
            this.busy.clear();
        }
    }

    /** Everything had time to arrive. Now the board and the code have to be complete. */
    async settle() {
        const everybody = await untilInside(this.people, 20_000);
        for (const end = Date.now() + LOST_MS + 2_000; Date.now() < end && (this.changes.size || this.letters.length);) await sleep(200);
        if (!everybody) { roomsNotChecked.add(1); return; }
        try {
            await this.checkBoard();
            if (this.usesCode) this.checkCode();
            roomsChecked.add(1);
            // So that a run without losses says 0, and not nothing
            editsLost.add(0);
            editsDoubled.add(0);
            codeDoubled.add(0);
            roomsNotChecked.add(0);
        } catch (e) {
            console.error(`Could not look at a board: ${e.message}`);
            roomsNotChecked.add(1);
        }
    }

    /** As the site does it when somebody opens the board, and again after a lost connection. */
    async readBoard(login) {
        const rows = [];
        for (let after = 0; after !== null;) {
            const page = await this.ask('GET', `/chats/${this.roomId}?after=${after}`, login);
            rows.push(...page.messages.map(row => JSON.parse(row.message)));
            after = page.nextCursor;
        }
        return rows;
    }

    async checkBoard() {
        const saved = new Map();
        for (const { shape } of await this.readBoard(pick(this.logins))) {
            if (saved.has(shape.id)) editsDoubled.add(1);
            saved.set(shape.id, shape);
        }
        // not_deleted: somebody deleted it and it is still there. old_place: an older version of it is saved.
        const lost = why => editsLost.add(1, { ...this.tag(), path: 'saved', why });
        for (const [id, shape] of this.board) {
            if (!saved.has(id)) lost('not_saved');
            else if (placeOf(saved.get(id)) !== placeOf(shape)) lost('old_place');
        }
        for (const id of saved.keys()) if (!this.board.has(id)) lost('not_deleted');
        // So that the next visit does not count it again
        this.board = saved;
    }

    /** Remembers how far the code of somebody went. The next one who opens the editor has to get all of it. */
    keepCode(person) {
        if (!person.code) return;
        this.written ??= new Map();
        this.written.set(person.code.client, person.code.clock);
    }

    checkCode() {
        const all = new Map(this.people.map(({ code }) => [code.client, code.clock]));
        for (const person of this.people) {
            this.keepCode(person);
            for (const [client, clock] of all) codeLost.add(Math.max(0, clock - (person.code.known.get(client) ?? 0)), { why: 'not_arrived' });
        }
    }

    /** What the server has when somebody opens the editor, compared with what was written there before. */
    codeOf(person, server) {
        for (const [client, clock] of this.written ?? []) {
            const has = server.get(client) ?? 0;
            if (has < clock) {
                codeLost.add(clock - has, { why: 'not_saved' });
                this.written.set(client, has);
            }
        }
    }
}
