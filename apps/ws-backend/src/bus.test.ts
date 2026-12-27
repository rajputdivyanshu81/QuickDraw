import { createServer, connect, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBus, type Bus } from './bus';

/** Needs a real Redis: what a connection does that hangs, or is not ready yet, cannot be pretended. */
const REDIS = process.env.REDIS_TEST_URL ?? '';
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 20 });
const roomId = 700_000 + Math.floor(Math.random() * 90_000);

const made: { quit(): Promise<unknown> }[] = [];
const servers: Server[] = [];
afterEach(async () => {
    await Promise.all(made.splice(0).map(b => b.quit()));
    servers.splice(0).forEach(s => s.close());
});
function bus(url: string, events: { message?: () => void, missed?: () => void } = {}): Bus {
    const b = createBus(url, { message: () => {}, missed: () => {}, ...events });
    made.push(b);
    return b;
}

/** Stands in front of Redis. `hang` keeps the connections of that moment open, and lets nothing through any more. */
async function proxy(delay = 0) {
    const { hostname, port } = new URL(REDIS);
    const hung = new Set<Socket>(), all = new Set<Socket>();
    let connections = 0;
    const server = createServer(client => {
        connections++;
        all.add(client);
        const redis = connect(Number(port) || 6379, hostname);
        for (const [one, other] of [[client, redis], [redis, client]] as const) {
            one.on('data', d => setTimeout(() => { if (!hung.has(client) && !other.destroyed) other.write(d); }, delay));
            one.on('close', () => other.destroy());
            one.on('error', () => {});
        }
    });
    servers.push(server);
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    return {
        url: `redis://127.0.0.1:${(server.address() as { port: number }).port}`,
        hang: () => all.forEach(s => hung.add(s)),
        get connections() { return connections; }
    };
}

describe.runIf(REDIS)('a connection to Redis', () => {
    // Once more if it fails: on a busy computer Redis itself can stand still for seconds. Then `other` connects again too, and what it sends meanwhile is lost
    it('that hangs without closing is replaced', { retry: 1, timeout: 45_000 }, async () => {
        const between = await proxy();
        const message = vi.fn(), missed = vi.fn(), heard = vi.fn();
        const mine = bus(between.url, { message, missed }), other = bus(REDIS, { message: heard });
        await pause(500);
        await mine.open(roomId); await other.open(roomId);
        other.send(roomId, { kind: 'hello' });
        await until(() => expect(message).toHaveBeenCalledOnce());
        const before = missed.mock.calls.length;
        between.hang();
        await until(() => expect(missed.mock.calls.length).toBeGreaterThan(before));
        // It says since when: before the connection hung, or a message could be forgotten
        expect(Date.now() - missed.mock.calls.at(-1)![0]).toBeLessThan(30_000);
        other.send(roomId, { kind: 'hello' });
        mine.send(roomId, { kind: 'hello' });
        await until(() => { expect(message).toHaveBeenCalledTimes(2); expect(heard).toHaveBeenCalledTimes(1); });
    });

    it('is made although many rooms are opened meanwhile', async () => {
        const between = await proxy(25);
        const missed = vi.fn(), message = vi.fn();
        const mine = bus(between.url, { message, missed }), other = bus(REDIS);
        let next = roomId;
        const opening = setInterval(() => void mine.open(next++), 10);
        await until(() => expect(missed).toHaveBeenCalled());
        clearInterval(opening);
        expect(between.connections).toBe(2);
        await pause(300);
        other.send(roomId, { kind: 'hello' });
        await until(() => expect(message).toHaveBeenCalledOnce());
    }, 30_000);
});

it('without an address there is nothing to connect', async () => {
    const none = bus('');
    expect(none.on).toBe(false);
    expect(await none.open(1)).toBe(false);
});
