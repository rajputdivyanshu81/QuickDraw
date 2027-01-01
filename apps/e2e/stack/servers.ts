import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, openSync, closeSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkLocalDatabase, checkLocalRedis } from './local-only.mjs';
import { E2E, LOGS, NEXT, ROOT, SITE_COPY, plainEnv } from './paths.mjs';

/** Where everything is. Two copies of each server, as behind a load balancer. */
export interface Stack {
    site: string;
    http: string[];
    ws: string[];
}

const COPIES = 2;
const START_MS = 60_000;
export const module = (file: string) => pathToFileURL(path.join(E2E, file)).href;

/** Empty and not left out: then an .env file cannot fill them in. Nothing outside this computer is used. */
const OUTSIDE = Object.fromEntries([
    'ANTHROPIC_API_KEY', 'BREVO_API_KEY', 'BREVO_API_URL', 'EMAIL_FROM', 'REMINDER_SECRET', 'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET',
    'STREAM_API_KEY', 'STREAM_API_SECRET', 'AWS_REGION', 'EMAIL_PROVIDER', 'REMINDER_QUEUE_ARN', 'REMINDER_ROLE_ARN', 'RABBITMQ_URL', 'KAFKA_BROKERS',
    'R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'SENTRY_DSN'
].map(name => [name, '']));

/** Ports that nobody uses. All are open at the same time, so that none is given twice. */
async function freePorts(count: number): Promise<number[]> {
    const taken = await Promise.all(Array.from({ length: count }, () => new Promise<net.Server>((resolve, reject) => {
        const server = net.createServer().once('error', reject).listen(0, () => resolve(server));
    })));
    const ports = taken.map(server => (server.address() as net.AddressInfo).port);
    await Promise.all(taken.map(server => new Promise(done => server.close(done))));
    return ports;
}

/** The servers go on without Redis, as they should. Then the tests would fail with no word about the reason. */
export function checkRedis(address: string): Promise<void> {
    const { hostname, port } = new URL(address);
    return new Promise((resolve, reject) => {
        const socket = net.connect(Number(port) || 6379, hostname, () => socket.write('PING\r\n'));
        socket.setTimeout(5_000, () => socket.destroy(new Error('no answer')));
        socket.once('data', () => { socket.destroy(); resolve(); });
        socket.once('error', e => reject(new Error(`No Redis at ${hostname}:${port}: ${e.message}`)));
    });
}

export interface Running {
    name: string;
    url: string;
    child: ChildProcess;
    stop: () => Promise<void>;
}

/** Starts one program and waits until it answers. `args` gets the port. */
export async function start(name: string, health: string, cwd: string, env: Record<string, string>, args: (port: number) => string[], port?: number): Promise<Running> {
    port ??= (await freePorts(1))[0]!;
    const file = path.join(LOGS, `${name}.log`), url = `http://localhost:${port}`;
    // The next test may start the same program, and the log of a test that failed is needed later
    if (existsSync(file)) renameSync(file, path.join(LOGS, `${name}-until-${Date.now()}.log`));
    const log = openSync(file, 'w');
    const child = spawn(process.execPath, ['--import', module('stack/stop-with-parent.mjs'), ...args(port)], {
        cwd, env: { ...plainEnv(), NODE_ENV: 'production', PORT: String(port), ...env }, stdio: ['ignore', log, log, 'ipc']
    });
    closeSync(log);
    const hasEnded = () => child.exitCode !== null || child.signalCode !== null;
    const stop = () => new Promise<void>(done => {
        if (hasEnded()) return done();
        child.once('exit', () => done());
        // At once, without time to save anything
        child.kill('SIGKILL');
    });

    const deadline = Date.now() + START_MS;
    while (Date.now() < deadline && !hasEnded()) {
        if (await fetch(url + health).then(res => res.ok, () => false)) return { name, url, child, stop };
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    await stop();
    throw new Error(`${name} did not start:\n${readFileSync(file, 'utf8')}`);
}

/** One copy of a server. `login`: with the pretended Clerk, or with the real one that checks tokens with a key of the test. `hook`: one more. */
export function startCopy(app: 'http-backend' | 'ws-backend', name: string, { database, redis }: { database: string; redis: string }, { login = 'pretend-clerk/hook.mjs', hook, env = {}, port }: { login?: string; hook?: string; env?: Record<string, string>; port?: number } = {}) {
    const settings = { ...OUTSIDE, CODE_RUNNER_URL: 'off', CLERK_SECRET_KEY: 'pretended', DATABASE_URL: checkLocalDatabase(database), REDIS_URL: checkLocalRedis(redis), ...env };
    // The logs are the working folder too: the servers read an .env file from there, and there is none
    return start(name, '/health', LOGS, settings, () => [...[login, hook].flatMap(file => file ? ['--import', module(file)] : []), path.join(ROOT, 'apps', app, 'dist/index.js')], port);
}

export async function startServers(addresses: { database: string; redis: string }): Promise<{ stack: Stack; stop: () => Promise<void> }> {
    rmSync(LOGS, { recursive: true, force: true });
    mkdirSync(LOGS, { recursive: true });

    const [sitePort, ...ports] = await freePorts(1 + 2 * COPIES);
    const env = { SITE_URL: `http://localhost:${sitePort}` };
    const copies = (app: 'http-backend' | 'ws-backend') => Array.from({ length: COPIES }, (_, i) => startCopy(app, `${app}-${i + 1}`, addresses, { env, port: ports.pop()! }));
    const http = copies('http-backend'), ws = copies('ws-backend');
    const site = start('site', '/signin', SITE_COPY, {}, port => [NEXT, 'start', '-p', String(port)], sitePort!);

    const all = await Promise.allSettled([...http, ...ws, site]);
    const running = all.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []));
    const stop = async () => {
        const ended = running.filter(({ child }) => child.exitCode !== null || child.signalCode !== null).map(({ name }) => name);
        await Promise.all(running.map(server => server.stop()));
        if (ended.length) throw new Error(`Stopped in the middle of the tests: ${ended.join(', ')}. Look in ${LOGS}`);
    };
    const failed = all.find(result => result.status === 'rejected');
    if (failed) {
        await stop();
        throw failed.reason;
    }
    const urls = (servers: Promise<Running>[]) => Promise.all(servers.map(async server => (await server).url));
    return { stack: { site: (await site).url, http: await urls(http), ws: (await urls(ws)).map(url => url.replace('http', 'ws')) }, stop };
}
