import { tracingChannel } from 'node:diagnostics_channel';
import { createServer } from 'node:http';
import { cleanLog } from '@repo/common/clean';
import { createReporter } from '@repo/monitoring/errors';
import { isMonitored, monitoringReady, nameWork, startMonitoring, stopMonitoring, watchMessage, watchRequest } from '@repo/monitoring';
import { partOfWork } from '@repo/monitoring/traces';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freePort, pretendReceivers } from './receivers';

const SETTINGS = ['METRICS_PORT', 'SENTRY_DSN', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'LOG_FORMAT', 'OTEL_TRACES_SAMPLER_ARG', 'REDIS_URL', 'KAFKA_BROKERS', 'PORT'];
const gauges = { connections: () => 3, rooms: () => 2, redisUp: () => true };
let receivers: Awaited<ReturnType<typeof pretendReceivers>>;
const written: string[] = [];

beforeEach(async () => {
    for (const name of SETTINGS) vi.stubEnv(name, '');
    receivers = await pretendReceivers();
    written.length = 0;
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, method).mockImplementation((...args) => { written.push(args.join(' ')); });
});
afterEach(async () => {
    await stopMonitoring();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await receivers.close();
});

it('without settings nothing is watched, sent or opened', async () => {
    startMonitoring({ service: 'quickdraw-ws', ...gauges });
    await monitoringReady();
    expect(isMonitored()).toBe(false);
    await watchMessage(async () => { nameWork('chat'); console.error('Something', new Error('broke')); });
    await stopMonitoring();
    expect(receivers.got).toEqual([]);
    expect((globalThis as { PRISMA_INSTRUMENTATION?: unknown }).PRISMA_INSTRUMENTATION).toBeUndefined();
});

it('the plain log keeps its form in production, and is cleaned', () => {
    vi.stubEnv('NODE_ENV', 'production');
    startMonitoring({ service: 'quickdraw-api', ...gauges });
    console.log('Server is running on port 3001');
    console.log('DATABASE_URL present:', true);
    console.error('Request failed:', new TypeError('got "ZQX7"'));
    expect(written.slice(0, 2)).toEqual(['Server is running on port 3001', 'DATABASE_URL present: true']);
    expect(written[2]).toMatch(/^Request failed: TypeError: got …\n    at .*monitoring\.test\.ts:\d+:\d+/);
});

it('LOG_FORMAT=json writes one object for each line, with the id of the request', async () => {
    vi.stubEnv('LOG_FORMAT', 'json');
    startMonitoring({ service: 'quickdraw-api', ...gauges });
    console.warn('Outside');
    console.error('(node:12) Warning: something is old');
    watchRequest('GET', '/rooms/:roomId').run(() => console.error('Request failed:', new Error('two\nlines')));
    expect(written.every(line => !line.includes('\n'))).toBe(true);
    const [outside, fromNode, inside] = written.map(line => JSON.parse(line));
    expect(outside).toEqual({ time: expect.any(String), level: 'warn', service: 'quickdraw-api', message: 'Outside' });
    expect(fromNode).toMatchObject({ level: 'warn' });
    expect(inside).toMatchObject({ level: 'error', message: 'Request failed: Error: two', work: 'GET /rooms/:roomId', requestId: expect.stringMatching(/^[0-9a-f-]{36}$/), stack: expect.stringContaining('monitoring.test.ts') });
});

it('serves the metrics on their own port, and a wrong or taken port stops nothing', async () => {
    const port = await freePort();
    vi.stubEnv('METRICS_PORT', String(port));
    vi.stubEnv('REDIS_URL', 'redis://x');
    startMonitoring({ service: 'quickdraw-ws', ...gauges });
    await monitoringReady();
    await watchMessage(async () => nameWork('chat'));
    await watchMessage(async () => {});
    const text = await (await fetch(`http://127.0.0.1:${port}/metrics?x=1`)).text();
    for (const line of ['quickdraw_ws_connections 3', 'quickdraw_ws_rooms 2', 'quickdraw_ws_messages_total{type="chat"} 1', 'quickdraw_ws_messages_total{type="invalid"} 1', 'quickdraw_ws_message_seconds_count 2', 'quickdraw_redis_up 1']) expect(text).toContain(line);
    expect(text).toContain('process_cpu_seconds_total');
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
    await stopMonitoring();
    await expect(fetch(`http://127.0.0.1:${port}/metrics`)).rejects.toThrow();

    vi.stubEnv('REDIS_URL', '');
    const other = createServer();
    await new Promise<void>(done => other.listen(port, done));
    for (const wrong of [String(port), 'abc', '70000']) {
        written.length = 0;
        vi.stubEnv('METRICS_PORT', wrong);
        startMonitoring({ service: 'quickdraw-ws', ...gauges });
        await monitoringReady();
        expect(written.join()).toContain('Could not start the metrics');
        await stopMonitoring();
    }
    await new Promise(done => other.close(done));
});

it('counts what never got to Kafka, and only when there is a Kafka', async () => {
    let lost = 0;
    const port = await freePort();
    const read = async () => (await (await fetch(`http://127.0.0.1:${port}/metrics`)).text()).match(/^quickdraw_history_lost_total.*$/m)?.[0];
    vi.stubEnv('METRICS_PORT', String(port));
    startMonitoring({ service: 'quickdraw-ws', ...gauges, historyLost: () => lost });
    await monitoringReady();
    expect(await read()).toBeUndefined();
    await stopMonitoring();

    vi.stubEnv('KAFKA_BROKERS', 'kafka:9092');
    startMonitoring({ service: 'quickdraw-ws', ...gauges, historyLost: () => lost });
    await monitoringReady();
    expect(await read()).toBe('quickdraw_history_lost_total 0');
    lost = 7;
    expect(await read()).toBe('quickdraw_history_lost_total 7');
    expect(await read()).toBe('quickdraw_history_lost_total 7');
});

it('there is no metric for Redis when there is no Redis', async () => {
    const port = await freePort();
    vi.stubEnv('METRICS_PORT', String(port));
    startMonitoring({ service: 'quickdraw-api', redisUp: () => false });
    await monitoringReady();
    watchRequest('GET', '/rooms/:roomId').done(200);
    const text = await (await fetch(`http://127.0.0.1:${port}/metrics`)).text();
    expect(text).not.toContain('quickdraw_');
    expect(text).toContain('http_request_duration_seconds_count{method="GET",route="/rooms/:roomId",status="200"} 1');
});

it('a report to Sentry has the cleaned error and our words, and nothing else', async () => {
    vi.stubEnv('LOG_FORMAT', 'json');
    vi.stubEnv('SENTRY_DSN', receivers.dsn);
    startMonitoring({ service: 'quickdraw-api', ...gauges });
    await monitoringReady();
    watchRequest('POST', '/ai-chat').run(() => {
        console.error('Review route error:', Object.assign(new Error('refused "ZQX7"'), { body: 'ZQX7', code: 'P2002' }));
        console.error('Auth error details:', { message: 'JWT is expired' });
        console.error('AI request failed:', 'AI_KEY_REJECTED');
        console.warn('No report for this');
    });
    await stopMonitoring();
    const reports = receivers.reports();
    expect(reports).toHaveLength(1);
    expect(Object.keys(reports[0]).sort()).toEqual(['environment', 'event_id', 'exception', 'fingerprint', 'level', 'message', 'platform', 'sdk', 'tags', 'timestamp']);
    expect(reports[0]).toMatchObject({
        message: 'Review route error: Error P2002: refused …',
        tags: { service: 'quickdraw-api', work: 'POST /ai-chat', request_id: expect.any(String) },
        sdk: { settings: { infer_ip: 'never' } }
    });
    expect(reports[0].exception.values[0].stacktrace.frames.at(-1).filename).toBe('packages/monitoring/src/monitoring.test.ts');
    expect(receivers.everything()).not.toContain('ZQX7');
});

it('the same problem is reported once in ten minutes, and never more than thirty in an hour', async () => {
    let time = 0;
    const reporter = createReporter(receivers.dsn, { platform: 'node', now: () => time })!;
    for (let i = 0; i < 50; i++) reporter.send(cleanLog([`Could not save room ${i}`]), {});
    await reporter.flush(2_000);
    expect(receivers.reports()).toHaveLength(1);
    time += 10 * 60_000;
    for (let i = 0; i < 50; i++) reporter.send(cleanLog(['a'.repeat(i + 1)]), {});
    await reporter.flush(2_000);
    expect(receivers.reports()).toHaveLength(30);
    expect(createReporter('nonsense', { platform: 'node' })).toBeNull();
});

it('a trace has the request and what it asked of the database and Redis, by name only', async () => {
    vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', receivers.collector);
    vi.stubEnv('OTEL_TRACES_SAMPLER_ARG', '1');
    startMonitoring({ service: 'quickdraw-api', ...gauges });
    await monitoringReady();
    const { helper } = (globalThis as unknown as { PRISMA_INSTRUMENTATION: { helper: { runInChildSpan(o: unknown, run: () => unknown): unknown } } }).PRISMA_INSTRUMENTATION;
    const redis = (command: string) => tracingChannel('ioredis:command').tracePromise(async () => 'OK', { command, args: ['ZQX7'] });
    await redis('get'); // outside of any work, so not traced
    const request = watchRequest('GET', '/rooms/:roomId');
    await new Promise<void>(done => request.run(async () => {
        await helper.runInChildSpan({ name: 'operation', attributes: { method: 'findUnique', model: 'Room', name: 'Room.findUnique', args: 'ZQX7' } }, async () => 1);
        await expect(helper.runInChildSpan({ name: 'operation', attributes: { name: 'Room.update' } }, async () => { throw new Error('ZQX7'); })).rejects.toThrow('ZQX7');
        await redis('publish');
        done();
    }));
    request.done(200);
    await stopMonitoring();
    const spans = receivers.spans();
    for (const name of ['GET /rooms/:roomId', 'prisma Room.findUnique', 'prisma Room.update', 'redis publish', 'quickdraw-api']) expect(spans).toContain(name);
    expect(spans).not.toContain('redis get');
    expect(receivers.everything()).not.toContain('ZQX7');
});

it('traces one of twenty unless told otherwise', () => {
    expect([undefined, '', 'x', '2', '0', '0.5'].map(partOfWork)).toEqual([0.05, 0.05, 0.05, 0.05, 0, 0.5]);
});

it('a receiver that does not answer holds up nothing for long', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SENTRY_DSN', 'http://public@127.0.0.1:1/1');
    vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', 'http://127.0.0.1:1');
    vi.stubEnv('OTEL_TRACES_SAMPLER_ARG', '1');
    startMonitoring({ service: 'quickdraw-api', ...gauges });
    await monitoringReady();
    watchRequest('GET', 'other').done(200);
    console.error('One');
    const from = performance.now();
    await stopMonitoring();
    expect(performance.now() - from).toBeLessThan(3_500);
});
