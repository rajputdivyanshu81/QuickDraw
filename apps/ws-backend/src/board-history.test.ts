import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import net, { type AddressInfo, type Socket } from 'node:net';
import { Worker } from 'node:worker_threads';
import WebSocket from 'ws';
import { Admin, Consumer, Reader, Writer, readRecordsBatch, stringDeserializers } from '@platformatic/kafka';
import type { BoardHistory } from './board-history';
import { freePort } from '../../../packages/monitoring/src/receivers';

const TOPIC = 'quickdraw.board-events';
/** A new thread has to load the client in `answerMs` too, which takes a second when the computer is busy. */
const FAST = { waiting: 1_000, batch: 100, collectMs: 10, retryMs: 50, answerMs: 3_000 };

// The real threads, but counted
vi.mock('node:worker_threads', async original => {
    const real = await original<typeof import('node:worker_threads')>();
    return { ...real, Worker: vi.fn(function (...args: ConstructorParameters<typeof real.Worker>) { return new real.Worker(...args); }) };
});
// The server gets the same short times as the tests
let limits = FAST;
vi.mock('./board-history', async original => {
    const { createBoardHistory } = await original<typeof import('./board-history')>();
    return { createBoardHistory: (env: NodeJS.ProcessEnv, own = limits) => createBoardHistory(env, own) };
});
const { createBoardHistory } = await import('./board-history');

/** Says and understands just enough to take events from the real client. */
class PretendKafka {
    how: 'works' | 'silent' | 'takes and never answers' | 'no topic' | 'topic without partitions' = 'works';
    events: { key: string, value: any, timestamp: number }[] = [];
    /** Everything that ever came in. */
    raw = Buffer.alloc(0);
    asked = 0;
    port = 0;
    private open = new Set<Socket>();
    private server = net.createServer(socket => {
        let rest = Buffer.alloc(0);
        this.open.add(socket);
        socket.on('error', () => {}).on('close', () => this.open.delete(socket)).on('data', part => {
            this.raw = Buffer.concat([this.raw, part]);
            rest = Buffer.concat([rest, part]);
            while (rest.length >= 4 && rest.length >= 4 + rest.readInt32BE()) {
                const end = 4 + rest.readInt32BE();
                this.answer(socket, Reader.from(rest.subarray(4, end)));
                rest = rest.subarray(end);
            }
        });
    });

    async start(port = 0) {
        await new Promise<void>(done => this.server.listen(port, '127.0.0.1', done));
        this.port = (this.server.address() as AddressInfo).port;
        return this;
    }
    async stop() {
        for (const socket of this.open) socket.destroy();
        await new Promise(done => this.server.close(done));
    }

    private answer(socket: Socket, request: Reader) {
        const api = request.readInt16();
        request.readInt16(); // the version, which is always the only one that we offer
        const id = request.readInt32();
        request.readNullableString(false);
        this.asked++;
        if (this.how === 'silent') return;
        const body = api === 18 ? this.versions() : api === 3 ? this.metadata() : this.produce(request);
        if (body) socket.write(Writer.create().appendInt32(id).appendFrom(body).prependLength().buffer);
    }
    private versions() {
        const known = [[0, 3, 3], [3, 1, 1], [18, 0, 3]];
        return Writer.create().appendInt16(0).appendArray(known, (w, api) => api.forEach(n => w.appendInt16(n))).appendInt32(0).appendTaggedFields();
    }
    private metadata() {
        const list = (w: Writer) => w.appendArray([1], (w, n) => w.appendInt32(n), false, false);
        const partitions = this.how === 'topic without partitions' ? [] : [0, 1, 2];
        return Writer.create()
            .appendArray([1], (w, n) => w.appendInt32(n).appendString('127.0.0.1', false).appendInt32(this.port).appendString(null, false), false, false)
            .appendInt32(1)
            .appendArray([TOPIC], (w, name) => w.appendInt16(this.how === 'no topic' ? 3 : 0).appendString(name, false).appendBoolean(false)
                .appendArray(this.how === 'no topic' ? [] : partitions, (w, n) => list(list(w.appendInt16(0).appendInt32(n).appendInt32(1))), false, false), false, false);
    }
    private produce(request: Reader) {
        request.readNullableString(false);
        expect(request.readInt16()).toBe(-1); // only when all copies have it
        request.readInt32();
        const topics = request.readArray(r => ({
            name: r.readString(false),
            partitions: r.readArray(r => {
                const index = r.readInt32();
                r.readInt32();
                const batch = readRecordsBatch(r);
                return { index, events: batch.records.map(e => ({ key: String(e.key), value: JSON.parse(String(e.value)), timestamp: Number(batch.firstTimestamp + e.timestampDelta) })) };
            }, false, false)
        }), false, false);
        if (this.how === 'takes and never answers') return null;
        this.events.push(...topics.flatMap(t => t.partitions.flatMap(p => p.events)));
        return Writer.create().appendArray(topics, (w, t) => w.appendString(t.name, false)
            .appendArray(t.partitions, (w, p) => w.appendInt32(p.index).appendInt16(0).appendInt64(0n).appendInt64(-1n), false, false), false, false).appendInt32(0);
    }
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 10 });
const written: string[] = [];
const histories: BoardHistory[] = [];
let kafka: PretendKafka;

const start = (env: NodeJS.ProcessEnv, own = FAST) => {
    const history = createBoardHistory(env, own);
    histories.push(history);
    return history;
};
const addMany = (history: BoardHistory, count: number, room = 1) => { for (let i = 0; i < count; i++) history.add(room, 'shape_changed'); };

beforeEach(async () => {
    kafka = await new PretendKafka().start();
    limits = FAST;
    written.length = 0;
    vi.mocked(Worker).mockClear();
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...args) => { written.push(args.join(' ')); });
});
afterEach(async () => {
    await Promise.all(histories.splice(0).map(history => history.stop(0)));
    await kafka.stop();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

describe('settings', () => {
    it('without KAFKA_BROKERS nothing starts, nothing is counted and nothing is logged', async () => {
        for (const env of [{}, { KAFKA_BROKERS: '' }, { KAFKA_BROKERS: ' ', KAFKA_USERNAME: 'only this' }]) {
            const history = start(env);
            addMany(history, 5_000);
            await history.stop(1_000);
            expect(history.lost).toBe(0);
        }
        expect(Worker).not.toHaveBeenCalled();
        expect(written).toEqual([]);
    });

    it.each([
        ['kafka', 'KAFKA_BROKERS'], ['kafka:9092,', 'KAFKA_BROKERS'], ['kafka:99999', 'KAFKA_BROKERS'], ['kafka:0', 'KAFKA_BROKERS'], ['https://kafka:9092', 'KAFKA_BROKERS'], ['a:1 b:2', 'KAFKA_BROKERS']
    ])('stops the server when it is told %s', (list, name) => {
        expect(() => start({ KAFKA_BROKERS: list })).toThrow(name);
        expect(Worker).not.toHaveBeenCalled();
    });

    it('stops the server when half of the login is missing, and never says the password', () => {
        expect(() => start({ KAFKA_BROKERS: 'kafka:9092', KAFKA_USERNAME: 'quickdraw' })).toThrow('KAFKA_PASSWORD');
        expect(() => start({ KAFKA_BROKERS: 'kafka:9092', KAFKA_PASSWORD: 'ZQX7' })).toThrow(/^(?!.*ZQX7).*KAFKA_USERNAME/);
    });

    it('never sends a login without encryption', async () => {
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}`, KAFKA_USERNAME: 'quickdraw', KAFKA_PASSWORD: 'ZQX7ZQX7' });
        addMany(history, 1);
        await until(() => expect(kafka.raw.length).toBeGreaterThan(0));
        expect(kafka.raw[0]).toBe(0x16); // the first byte of TLS
        await until(() => expect(written).toHaveLength(1));
        expect(kafka.raw.includes('quickdraw')).toBe(false);
    });
});

describe('sending', () => {
    it('keeps the order of each board, and starts one thread', async () => {
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` });
        const from = Date.now();
        for (let i = 0; i < 300; i++) history.add(i % 7, (['shape_added', 'shape_changed', 'shape_deleted'] as const)[i % 3]!);
        await until(() => expect(kafka.events).toHaveLength(300));
        for (let room = 0; room < 7; room++) {
            const expected = Array.from({ length: 300 }, (_, i) => i).filter(i => i % 7 === room).map(i => ['shape_added', 'shape_changed', 'shape_deleted'][i % 3]);
            expect(kafka.events.filter(e => e.key === String(room)).map(e => e.value.kind)).toEqual(expected);
        }
        for (const { key, value, timestamp } of kafka.events) {
            expect(Object.keys(value)).toEqual(['room', 'kind', 'at']);
            expect(value.room).toBe(Number(key));
            expect(timestamp).toBe(value.at);
            expect(value.at).toBeGreaterThanOrEqual(from);
        }
        expect(Worker).toHaveBeenCalledTimes(1);
        await until(() => expect(written).toEqual(['Kafka takes the history of the boards.']));
        expect(history.lost).toBe(0);
    });

    it('sends what waited when Kafka was away at the start', async () => {
        const { port } = kafka;
        await kafka.stop();
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${port}` });
        addMany(history, 20);
        await until(() => expect(written).toHaveLength(1));
        expect(written[0]).toContain('ECONNREFUSED');
        await new Promise(done => setTimeout(done, 300)); // some more tries, which say nothing
        await kafka.start(port);
        await until(() => expect(kafka.events).toHaveLength(20));
        await until(() => expect(written).toEqual([expect.stringContaining('does not take'), 'Kafka takes the history of the boards.']));
        expect(history.lost).toBe(0);
    });

    it('goes on after Kafka was lost in the middle', async () => {
        const { port } = kafka;
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${port}` });
        addMany(history, 5);
        await until(() => expect(written).toHaveLength(1));
        await kafka.stop();
        addMany(history, 5);
        await until(() => expect(written).toHaveLength(2));
        await kafka.start(port);
        await until(() => expect(kafka.events).toHaveLength(10));
        await until(() => expect(written).toHaveLength(3));
        expect(Worker).toHaveBeenCalledTimes(1);
    });

    it.each(['silent', 'takes and never answers'] as const)('starts a new thread when Kafka hangs: %s', async how => {
        kafka.how = how;
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` });
        addMany(history, 5);
        await until(() => expect(vi.mocked(Worker).mock.calls.length).toBeGreaterThan(1));
        expect(written).toEqual([expect.stringContaining('no answer')]);
        kafka.how = 'works';
        await until(() => expect(kafka.events).toHaveLength(5));
        expect(history.lost).toBe(0);
    });

    it('waits for a topic that is not there', async () => {
        kafka.how = 'no topic';
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` });
        addMany(history, 5);
        await until(() => expect(written).toEqual([expect.stringContaining('UNKNOWN_TOPIC_OR_PARTITION')]));
        kafka.how = 'works';
        await until(() => expect(kafka.events).toHaveLength(5));
    });

    // In the main thread this error would end the whole server
    it('survives an answer that the client cannot handle', async () => {
        kafka.how = 'topic without partitions';
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` });
        addMany(history, 5);
        await until(() => expect(vi.mocked(Worker).mock.calls.length).toBeGreaterThan(1));
        expect(written).toEqual([expect.stringContaining('TypeError')]);
        kafka.how = 'works';
        await until(() => expect(kafka.events).toHaveLength(5));
    });

    it('throws away and counts what does not fit into the list, and keeps the oldest', async () => {
        kafka.how = 'silent';
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` }, { ...FAST, waiting: 50 });
        addMany(history, 50, 1);
        addMany(history, 25, 2);
        expect(history.lost).toBe(25);
        kafka.how = 'works';
        await until(() => expect(kafka.events).toHaveLength(50));
        expect(new Set(kafka.events.map(e => e.key))).toEqual(new Set(['1']));
        expect(history.lost).toBe(25);
    });
});

describe('stopping', () => {
    it('sends everything that waits, also many batches, and does not wait for the pause', async () => {
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` }, { ...FAST, waiting: 20_000, batch: 1_000, collectMs: 60_000 });
        addMany(history, 20_000);
        await history.stop(20_000);
        expect(kafka.events).toHaveLength(20_000);
        expect(history.lost).toBe(0);
    });

    it.each(['silent', 'takes and never answers', 'away'] as const)('gives up after its limit when Kafka is not there: %s', async how => {
        if (how === 'away') await kafka.stop();
        else kafka.how = how;
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` }, { ...FAST, answerMs: 20_000 });
        addMany(history, 30);
        const from = performance.now();
        await history.stop(500);
        expect(performance.now() - from).toBeGreaterThan(450);
        expect(performance.now() - from).toBeLessThan(1_000);
        expect(history.lost).toBe(30);
        expect(written.at(-1)).toMatch(/^30 events/);
        history.add(1, 'shape_added');
        expect(history.lost).toBe(31);
    });

    it('does not wait at all when nothing is left', async () => {
        kafka.how = 'silent';
        const history = start({ KAFKA_BROKERS: `127.0.0.1:${kafka.port}` });
        const from = performance.now();
        await history.stop(5_000);
        expect(performance.now() - from).toBeLessThan(100);
    });
});

// ---- The drawing server with it ----

const db = vi.hoisted(() => ({
    user: { upsert: async ({ where }: any) => ({ id: where.id, name: 'ZQX7 Miller' }), findUnique: async () => null, findMany: async () => [] },
    room: {
        findUnique: async ({ select }: any) => ({
            id: 7, slug: 'ZQX7-board', adminId: 'ZQX7-user', visibility: 'LINK', shareKey: 'ZQX7-key', interview: null,
            members: [{ userId: 'ZQX7-other', role: 'EDITOR' }].filter(m => m.userId === select.members?.where.userId)
        }),
        findMany: async () => [], updateMany: async () => ({ count: 1 })
    },
    chat: {
        saved: [] as string[],
        create: async ({ data }: any) => { db.chat.saved.push(data.shapeId); return { id: db.chat.saved.length }; },
        findFirst: async ({ where }: any) => db.chat.saved.includes(where.OR[0].shapeId) ? { id: 1 } : null,
        update: async () => ({ id: 1 }),
        deleteMany: async ({ where }: any) => {
            const before = db.chat.saved.length;
            db.chat.saved = db.chat.saved.filter(id => id !== where.OR[0].shapeId);
            return { count: before - db.chat.saved.length };
        }
    },
    roomMessage: { create: async () => ({ id: 1 }) },
    codeDocument: { findUnique: async () => null },
    $queryRaw: async () => []
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (token: string) => ({ sub: token, name: 'ZQX7 Miller' }),
    createClerkClient: () => ({ users: { getUser: async () => ({ fullName: 'ZQX7 Miller', username: null }) } })
}));

interface Client { got: any[], send(message: object): void, ws: WebSocket }

/** A new copy of the server with these settings, and two people in one room. */
async function startServer(brokers: string) {
    const port = await freePort();
    vi.resetModules();
    vi.stubEnv('PORT', String(port));
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('KAFKA_BROKERS', brokers);
    db.chat.saved = [];
    const server = await import('./index');
    const join = async (user: string): Promise<Client> => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}?token=${user}`), got: any[] = [];
        ws.on('message', data => got.push(JSON.parse(String(data))));
        await new Promise((done, failed) => ws.on('open', done).on('error', failed));
        ws.send(JSON.stringify({ type: 'join_room', roomId: '7' }));
        await until(() => expect(got).toContainEqual(expect.objectContaining({ type: 'room_access' })));
        return { ws, got, send: message => ws.send(JSON.stringify({ roomId: '7', ...message })) };
    };
    return { ...server, a: await join('ZQX7-user'), b: await join('ZQX7-other') };
}
const drawing = (id: string) => ({ type: 'chat', message: JSON.stringify({ shape: { id, type: 'text', text: 'ZQX7 secret' } }) });

/** Draws one shape after the other and returns how long each took to the other person, in ms, the fastest first. */
async function timeDrawings(a: Client, b: Client, count: number, halfway: () => void) {
    const times: number[] = [];
    for (let i = 0; i < count; i++) {
        if (i === count / 2) halfway();
        const from = performance.now();
        const arrived = new Promise<void>(done => {
            const look = (data: WebSocket.RawData) => {
                if (!String(data).includes(`shape-${i}\\"`)) return;
                b.ws.off('message', look);
                done();
            };
            b.ws.on('message', look);
        });
        a.send(drawing(`shape-${i}`));
        await arrived;
        times.push(performance.now() - from);
    }
    return times.sort((x, y) => x - y);
}

describe('the drawing server', () => {
    it('writes down the three kinds of changes that are saved, and nothing private', async () => {
        const { a, b, shutdown } = await startServer(`127.0.0.1:${kafka.port}`);
        a.send(drawing('ZQX7-1'));
        await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'chat' })));
        a.send({ type: 'update_shape', shape: { id: 'ZQX7-1', type: 'text', text: 'ZQX7 new' } });
        await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'update_shape' })));
        a.send({ type: 'delete_shape', shapeId: 'ZQX7-1' });
        await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'delete_shape' })));
        // None of these change a drawing
        a.send({ type: 'delete_shape', shapeId: 'ZQX7-1' });
        a.send({ type: 'update_shape', shape: { id: 'ZQX7-gone', type: 'rect' } });
        a.send({ type: 'laser_pointer', x: 1, y: 2 });
        a.send({ type: 'group_message', message: 'ZQX7 hello' });
        await until(() => expect(b.got).toContainEqual(expect.objectContaining({ type: 'group_message' })));
        await shutdown();
        expect(kafka.events.map(e => [e.key, e.value.room, e.value.kind])).toEqual([['7', 7, 'shape_added'], ['7', 7, 'shape_changed'], ['7', 7, 'shape_deleted']]);
        expect(kafka.raw.includes(TOPIC)).toBe(true);
        expect(kafka.raw.includes('ZQX7')).toBe(false);
    });

    it('is as fast as without Kafka, whatever Kafka does', async () => {
        const COUNT = 150;
        const median: Record<string, number> = {};
        const states = ['off', 'works', 'silent', 'takes and never answers', 'topic without partitions', 'lost in the middle', 'away'] as const;
        limits = { ...FAST, waiting: 50, answerMs: 700 };
        for (const state of states) {
            if (state === 'away') await kafka.stop();
            else kafka.how = state === 'off' || state === 'lost in the middle' ? 'works' : state;
            const { a, b, shutdown } = await startServer(state === 'off' ? '' : `127.0.0.1:${kafka.port}`);
            const times = await timeDrawings(a, b, COUNT, () => { if (state === 'lost in the middle') void kafka.stop(); });
            median[state] = times[COUNT / 2]!;
            // If a drawing waited for Kafka just once, it would be this one
            expect(times.at(-1), state).toBeLessThan(500);
            expect(db.chat.saved, state).toHaveLength(COUNT);
            expect(a.ws.readyState, state).toBe(WebSocket.OPEN);
            await shutdown();
        }
        for (const state of states) expect(median[state], JSON.stringify(median)).toBeLessThan(median.off! + 10);
    }, 90_000);

    it('stops in time while Kafka hangs, and every drawing is saved', async () => {
        kafka.how = 'silent';
        limits = { ...FAST, answerMs: 20_000 };
        const { a, shutdown } = await startServer(`127.0.0.1:${kafka.port}`);
        for (let i = 0; i < 40; i++) a.send(drawing(`shape-${i}`));
        const from = performance.now();
        await shutdown();
        expect(performance.now() - from).toBeLessThan(4_000);
        expect(db.chat.saved).toHaveLength(40);
        expect(written.at(-1)).toMatch(/^40 events/);
    });

    it('does not start with a wrong setting', async () => {
        await expect(startServer('kafka')).rejects.toThrow('KAFKA_BROKERS');
    });
});

// docker run -d --rm -p 127.0.0.1:9092:9092 apache/kafka-native:4.2.2, then KAFKA_TEST_BROKERS=127.0.0.1:9092
const REAL = process.env.KAFKA_TEST_BROKERS;
describe.skipIf(!REAL)('with a real Kafka', () => {
    it('says that the topic is missing, and sends everything once it is there', async () => {
        const client = { clientId: 'test', bootstrapBrokers: REAL!.split(',') };
        const admin = new Admin(client);
        expect(await admin.listTopics(), 'this test needs a new, empty Kafka').not.toContain(TOPIC);
        const history = start({ KAFKA_BROKERS: REAL }, { ...FAST, answerMs: 20_000, retryMs: 500 });
        for (let i = 0; i < 500; i++) history.add(i % 5, i % 2 ? 'shape_added' : 'shape_changed');
        await until(() => expect(written).toEqual([expect.stringContaining('UNKNOWN_TOPIC_OR_PARTITION')]));
        await admin.createTopics({ topics: [TOPIC], partitions: 3, replicas: 1 });
        await until(() => expect(written.at(-1)).toBe('Kafka takes the history of the boards.'));
        await history.stop(10_000);
        expect(history.lost).toBe(0);

        const consumer = new Consumer({ ...client, groupId: `test-${Date.now()}`, deserializers: stringDeserializers });
        const got: { key: string, kind: string }[] = [];
        for await (const message of await consumer.consume({ topics: [TOPIC], mode: 'earliest', autocommit: false })) {
            got.push({ key: message.key, kind: JSON.parse(message.value).kind });
            if (got.length === 500) break;
        }
        await consumer.close(true);
        await admin.deleteTopics({ topics: [TOPIC] });
        await admin.close();
        for (let room = 0; room < 5; room++) {
            const expected = Array.from({ length: 500 }, (_, i) => i).filter(i => i % 5 === room).map(i => i % 2 ? 'shape_added' : 'shape_changed');
            expect(got.filter(e => e.key === String(room)).map(e => e.kind)).toEqual(expected);
        }
    }, 60_000);
});
