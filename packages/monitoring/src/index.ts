/**
 * SERVER ONLY. Lets us see when something breaks. Every part is off until its setting is there, and its library is
 * not even loaded before that: METRICS_PORT, SENTRY_DSN, OTEL_EXPORTER_OTLP_ENDPOINT and LOG_FORMAT=json.
 */
import type { CleanLog } from '@repo/common/clean';
import type { Reporter } from '@repo/monitoring/errors';
import { cleanConsole, say } from '@repo/monitoring/logs';
import type { Gauges, Metrics } from '@repo/monitoring/metrics';
import type { Traces } from '@repo/monitoring/traces';
import { currentWork, during, newWork } from '@repo/monitoring/work';

const setting = (name: string) => process.env[name]?.trim() || undefined;

/** People are turned away and AI keys are refused all day long. That is no error of ours, and it would use up the reports. */
const EXPECTED = /^(?:Auth error details|Auth failed|WS Auth Failed|AI request failed|AI review failed|Failed to parse WS message)/;

let on = false;
let service = '';
let metrics: Metrics | null = null, reporter: Reporter | null = null, traces: Traces | null = null;
let ready: Promise<unknown> = Promise.resolve();
let restoreConsole = () => {};

/** Whether anything wants to know about each request. */
export const isMonitored = () => on;

function report(log: CleanLog) {
    if (!reporter || EXPECTED.test(log.text)) return;
    const work = currentWork();
    reporter.send(log, { service, ...(work && { request_id: work.id, ...(work.name && { work: work.name }) }) });
}

/** Call it once, after the settings were read. The libraries load in the background. */
export function startMonitoring(options: { service: 'quickdraw-api' | 'quickdraw-ws' | 'quickdraw-worker' } & Gauges): void {
    const { service: name, ...gauges } = options;
    service = name;
    const json = setting('LOG_FORMAT') === 'json';
    // A developer wants to see everything, and the tests listen to the console themselves
    const isOwnComputer = ['development', 'test'].includes(process.env.NODE_ENV ?? '');
    if (json || !isOwnComputer) {
        restoreConsole = cleanConsole({ json, service, failed: report });
        // Node would write the error as it is
        process.on('uncaughtException', stopAfterCrash);
    }

    const port = setting('METRICS_PORT'), dsn = setting('SENTRY_DSN'), collector = setting('OTEL_EXPORTER_OTLP_ENDPOINT');
    on = !!(json || port || dsn || collector);
    const load = async (what: string, work: () => Promise<void>) => {
        try {
            await work();
        } catch (e) {
            // Whoever watches must never stop what is watched
            say('warn', `Could not start ${what}: ${(e as { code?: string } | null)?.code ?? (e instanceof Error ? e.name : 'unknown')}`);
        }
    };
    ready = Promise.all([
        port && load('the metrics', async () => {
            const number = Number(port);
            if (!Number.isInteger(number) || number < 1 || number > 65535 || port === setting('PORT')) throw new RangeError('METRICS_PORT');
            metrics = await (await import('@repo/monitoring/metrics')).startMetrics(number, gauges);
        }),
        dsn && load('the error reports', async () => {
            const { createReporter } = await import('@repo/monitoring/errors');
            reporter = createReporter(dsn, {
                platform: 'node',
                environment: setting('SENTRY_ENVIRONMENT') ?? process.env.NODE_ENV ?? 'production',
                release: setting('SENTRY_RELEASE') ?? setting('RENDER_GIT_COMMIT')
            });
            if (!reporter) throw new TypeError('SENTRY_DSN');
        }),
        collector && load('the traces', async () => {
            traces = await (await import('@repo/monitoring/traces')).startTraces(service);
        })
    ]);
}

/** Resolves when everything that was asked for is running. */
export const monitoringReady = async () => { await ready; };

async function within(ms: number, work: Promise<unknown>): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([work.catch(() => {}), new Promise(done => { timer = setTimeout(done, ms); })]);
    clearTimeout(timer);
}

/** Sends what is still waiting. At most about two seconds, also when nobody answers. */
export async function stopMonitoring(): Promise<void> {
    await within(1_000, ready);
    await within(2_000, Promise.all([reporter?.flush(2_000), traces?.stop(), metrics?.stop()]));
    metrics = reporter = traces = null;
    on = false;
    process.off('uncaughtException', stopAfterCrash);
    restoreConsole();
    restoreConsole = () => {};
}

let crashed = false;
/** As without us, the process ends: after such an error nobody knows what still works. */
function stopAfterCrash(error: unknown) {
    if (crashed) return;
    crashed = true;
    const say = () => console.error('The server stops after an error that nothing caught:', error);
    if (!on) {
        say();
        process.exit(1);
    }
    // It may have broken so early that nobody could report it yet
    void within(1_000, ready).then(say).then(stopMonitoring).finally(() => process.exit(1));
}

/** Names what is being done now. Only with words of ours: it is written down everywhere. */
export function nameWork(name: string): void {
    const work = currentWork();
    if (work) work.name = name;
}

/** Watches one message on a WebSocket. `nameWork` says of what kind it was, once that is known. */
export async function watchMessage(handle: () => Promise<void>): Promise<void> {
    if (!on) return handle();
    const work = newWork(), from = performance.now();
    traces?.start(work);
    try {
        await during(work, handle);
    } catch (e) {
        work.failed = true;
        throw e;
    } finally {
        const type = work.name ?? 'invalid';
        metrics?.message(type, (performance.now() - from) / 1000);
        traces?.end(work, `ws ${type}`, { 'messaging.type': type });
    }
}

/**
 * Watches one request. `run` does the work of it, and `done` is for when it is answered. `route` is its pattern, such as
 * /rooms/:roomId, never the address itself.
 */
export function watchRequest(method: string, route: string): { run(handle: () => void): void; done(status: number): void } {
    const work = newWork(), from = performance.now();
    work.name = `${method} ${route}`;
    traces?.start(work);
    return {
        run: handle => during(work, handle),
        done(status) {
            work.failed = status >= 500;
            metrics?.request(method, route, status, (performance.now() - from) / 1000);
            traces?.end(work, `${method} ${route}`, { 'http.request.method': method, 'http.route': route, 'http.response.status_code': status });
        }
    };
}
