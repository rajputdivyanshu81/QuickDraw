import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Worker } from './worker.js';

const tasks = vi.hoisted(() => ({
    isEmailReady: vi.fn(), isQueueOn: vi.fn(), isRabbitConnected: vi.fn(), sendDueReminder: vi.fn(), sendQueuedEmail: vi.fn(), stopRabbit: vi.fn(), sweepEmails: vi.fn(), takeFromQueue: vi.fn()
}));
vi.mock('http-backend/tasks', () => tasks);

/** A small SQS. A message that was taken stays hidden until it is deleted or its pause is over, which no test waits for. */
let queue: { id: string; body: string; tries: number }[], deleted: string[], pauses: [id: string, seconds: number][], isAway: boolean;
const sqs = createServer((req, res) => {
    let text = '';
    req.on('data', d => { text += d; }).on('end', async () => {
        const body = JSON.parse(text), action = String(req.headers['x-amz-target']).split('.')[1];
        if (isAway) return req.socket.destroy();
        const answer = (value: object) => res.writeHead(200, { 'content-type': 'application/x-amz-json-1.0' }).end(JSON.stringify(value));
        if (action === 'DeleteMessage') { deleted.push(body.ReceiptHandle); return answer({}); }
        if (action === 'ChangeMessageVisibility') { pauses.push([body.ReceiptHandle, body.VisibilityTimeout]); return answer({}); }
        expect(body).toMatchObject({ WaitTimeSeconds: 20, MaxNumberOfMessages: 5 });
        const gone = new Promise(resolve => req.socket.once('close', resolve));
        while (!queue.length && !req.socket.destroyed) await Promise.race([gone, new Promise(r => setTimeout(r, 10))]);
        if (req.socket.destroyed) return;
        answer({ Messages: queue.splice(0, 5).map(m => ({ MessageId: m.id, ReceiptHandle: m.id, Body: m.body, MD5OfBody: createHash('md5').update(m.body).digest('hex'), Attributes: { ApproximateReceiveCount: String(m.tries) } })) });
    });
});
const put = (id: string, body: unknown = { id }, tries = 1) => queue.push({ id, body: typeof body === 'string' ? body : JSON.stringify(body), tries });

let start: typeof import('./worker.js')['startWorker'], worker: Worker | null;
const run = async () => { worker = await start(); return worker; };
const health = async () => {
    const res = await fetch(`http://127.0.0.1:${worker!.port}/health`);
    return { code: res.status, ...await res.json() as object };
};
const soon = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 10 });

beforeAll(async () => {
    await new Promise<void>(done => sqs.listen(0, '127.0.0.1', done));
    Object.assign(process.env, { AWS_REGION: 'ap-south-1', AWS_ACCESS_KEY_ID: 'made-up', AWS_SECRET_ACCESS_KEY: 'made-up', AWS_ENDPOINT_URL_SQS: address(), PORT: '0' });
    ({ startWorker: start } = await import('./worker.ts'));
});
afterAll((): void => { (sqs as Server).close(); });
const address = () => `http://127.0.0.1:${(sqs.address() as AddressInfo).port}`;

beforeEach(() => {
    vi.resetAllMocks();
    [queue, deleted, pauses, isAway, worker] = [[], [], [], false, null];
    Object.assign(process.env, { REMINDER_QUEUE_URL: `${address()}/123456789012/reminders`, RABBITMQ_URL: 'amqp://test' });
    tasks.isEmailReady.mockReturnValue(true);
    tasks.isQueueOn.mockReturnValue(false);
    tasks.sweepEmails.mockResolvedValue(0);
    for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(async () => { await worker?.stop(); });

describe('reminders out of SQS', () => {
    it('a message goes only after its reminder was sent, and one that failed comes again after a longer and longer pause', async () => {
        tasks.sendDueReminder.mockImplementation(async (m: { id: string }) => { if (m.id !== 'good') throw new Error('c@test.dev'); });
        put('good'); put('first'); put('third', undefined, 3); put('ninth', undefined, 9); put('unreadable', '{');
        await run();
        await soon(() => expect(pauses).toHaveLength(4));
        expect(deleted).toEqual(['good']);
        expect(Object.fromEntries(pauses)).toEqual({ first: 15, third: 180, ninth: 300, unreadable: 15 });
        expect(JSON.stringify((console.error as any).mock.calls)).not.toContain('test.dev');
    });

    it('stops at once while it waits, and finishes what it began', async () => {
        await run();
        await new Promise(r => setTimeout(r, 50));
        const before = Date.now();
        await worker!.stop();
        expect(Date.now() - before).toBeLessThan(1000);

        // Until our SQS has noticed that nobody waits any more. The real one hides a message that nobody took for two minutes.
        await new Promise(r => setTimeout(r, 100));
        let finish!: () => void;
        tasks.sendDueReminder.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
        put('slow');
        await run();
        await soon(() => expect(tasks.sendDueReminder).toHaveBeenCalled());
        const stopped = worker!.stop();
        put('later');
        await new Promise(r => setTimeout(r, 50));
        expect(deleted).toEqual([]);
        finish();
        await stopped;
        expect([deleted, queue.map(m => m.id)]).toEqual([['slow'], ['later']]);
    });

    it('SQS that is away does not end the worker or make it look broken', async () => {
        isAway = true;
        await run();
        await soon(() => expect(console.warn).toHaveBeenCalledWith('No answer from SQS:', expect.any(String)));
        expect(await health()).toEqual({ code: 200, status: 'ok', rabbitmq: 'off', reminders: 'away' });
    });
});

describe('emails', () => {
    it('are taken from RabbitMQ and swept, also without SQS, and RabbitMQ that is away is no reason for a restart', async () => {
        process.env.REMINDER_QUEUE_URL = '';
        tasks.isQueueOn.mockReturnValue(true);
        await run();
        expect(tasks.takeFromQueue).toHaveBeenCalledExactlyOnceWith('amqp://test', 5, tasks.sendQueuedEmail);
        expect(tasks.sweepEmails).toHaveBeenCalledTimes(1);
        expect(await health()).toEqual({ code: 200, status: 'ok', rabbitmq: 'away', reminders: 'off' });
        tasks.isRabbitConnected.mockReturnValue(true);
        expect(await health()).toMatchObject({ rabbitmq: 'ok' });
        // A loop that hangs is one
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 });
        expect(await health()).toMatchObject({ code: 503, status: 'stuck' });
        vi.useRealTimers();
        await worker!.stop();
        expect(tasks.stopRabbit).toHaveBeenCalledTimes(1);
    });

    it('does not start without anything to do, or without email', async () => {
        process.env.REMINDER_QUEUE_URL = '';
        await expect(run()).rejects.toThrow('nothing to do');
        tasks.isEmailReady.mockReturnValue(false);
        await expect(run()).rejects.toThrow('Email is not set up');
    });
});
