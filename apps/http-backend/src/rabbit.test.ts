import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMAILS, FAILED, isRabbitConnected, putIntoQueue, stopRabbit, takeFromQueue } from './rabbit.ts';

/** A RabbitMQ whose two queues may be deleted. Without it, only what happens when it is away is tested. */
const REAL = process.env.RABBITMQ_TEST_URL;
const soon = (check: () => unknown) => vi.waitFor(check, { timeout: 15_000, interval: 50 });

beforeEach(() => { for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {}); });
afterEach(async () => { await stopRabbit(); });

it('without a setting nothing is put anywhere', async () => {
    vi.stubEnv('RABBITMQ_URL', '');
    expect(await putIntoQueue('1')).toBe(false);
});

it('a RabbitMQ that is away or does not answer costs a few seconds, and its password is in no log', async () => {
    const silent = createServer(() => {});
    await new Promise<void>(done => silent.listen(0, '127.0.0.1', done));
    for (const port of [1, (silent.address() as AddressInfo).port]) {
        vi.stubEnv('RABBITMQ_URL', `amqp://user:very-secret@127.0.0.1:${port}`);
        const before = Date.now();
        expect(await putIntoQueue('1')).toBe(false);
        expect(Date.now() - before).toBeLessThan(7_000);
        await stopRabbit();
    }
    expect(JSON.stringify((console.warn as any).mock.calls)).not.toContain('very-secret');
    silent.close();
}, 20_000);

describe.skipIf(!REAL)('with a real RabbitMQ', () => {
    beforeEach(async () => {
        vi.stubEnv('RABBITMQ_URL', REAL);
        const { connect } = await import('amqplib');
        const c = await connect(REAL!), ch = await c.createChannel();
        for (const name of [EMAILS, FAILED]) await ch.deleteQueue(name);
        await c.close();
    });
    const failed = async () => {
        const { connect } = await import('amqplib');
        const c = await connect(REAL!), ch = await c.createChannel();
        const msg = await ch.get(FAILED, { noAck: true });
        await c.close();
        return msg && msg.content.toString();
    };

    it('gives each message to the worker, a few at once, and keeps those that were given up apart', async () => {
        const seen: string[] = [];
        let now = 0, most = 0;
        takeFromQueue(REAL!, 3, async id => {
            most = Math.max(most, ++now);
            await new Promise(r => setTimeout(r, 30));
            now--;
            seen.push(id);
            if (id === '5') throw new Error('the database is away');
            return id !== '7';
        });
        const ids = Array.from({ length: 20 }, (_, i) => String(i));
        expect(await Promise.all(ids.map(putIntoQueue))).toEqual(ids.map(() => true));
        await soon(() => expect(seen).toHaveLength(20));
        expect(new Set(seen)).toEqual(new Set(ids));
        expect(most).toBe(3);
        await soon(async () => expect(await failed()).toBe('7'));
        expect(await failed()).toBe(false);
    }, 30_000);

    it('finishes the message it has before it stops, and leaves the others', async () => {
        const done: string[] = [];
        takeFromQueue(REAL!, 1, async id => { await new Promise(r => setTimeout(r, 300)); done.push(id); return true; });
        await Promise.all(['1', '2', '3'].map(putIntoQueue));
        await stopRabbit();
        expect(done.length).toBeLessThan(3);
        const rest: string[] = [];
        takeFromQueue(REAL!, 5, async id => { rest.push(id); return true; });
        await soon(() => expect([...done, ...rest].sort()).toEqual(['1', '2', '3']));
    }, 30_000);

    it('connects again after somebody deleted the queue', async () => {
        const seen: string[] = [];
        takeFromQueue(REAL!, 5, async id => { seen.push(id); return true; });
        await putIntoQueue('1');
        await soon(() => expect(seen).toEqual(['1']));
        const { connect } = await import('amqplib');
        const c = await connect(REAL!), ch = await c.createChannel();
        await ch.deleteQueue(EMAILS);
        await c.close();
        await soon(() => expect(isRabbitConnected()).toBe(false));
        await soon(() => expect(isRabbitConnected()).toBe(true));
        expect(await putIntoQueue('2')).toBe(true);
        await soon(() => expect(seen).toEqual(['1', '2']));
    }, 40_000);
});
