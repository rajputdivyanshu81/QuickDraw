// Runs a load test on this computer: two copies of each server, k6, and a look at the servers meanwhile.
//   node local/run.mjs drawing.js --people 20
// README.md has the settings. apps/e2e has a similar helper, but that one needs the site, builds into the folder of
// the product, deletes its database, and wants another name for it.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { makeLogins } from '../login/make-logins.mjs';

const HERE = fileURLToPath(new URL('..', import.meta.url)), ROOT = path.resolve(HERE, '../..');
/** Outside the repository, so that nobody's build is replaced and nothing of this is committed. */
const WORK = process.env.LOAD_WORK_DIR ?? path.join(os.tmpdir(), 'quickdraw-load-tests');
const APPS = ['http-backend', 'ws-backend'];

const { values: option, positionals: [script = 'drawing.js'] } = parseArgs({
    allowPositionals: true,
    options: {
        profile: { type: 'string', default: 'smoke' }, people: { type: 'string' }, time: { type: 'string' }, steps: { type: 'string' },
        copies: { type: 'string', default: '2' },
        /** Break something on purpose, or add and take away copies while people are drawing. */
        'without-redis': { type: 'boolean' }, change: { type: 'string' },
        /** Do not build again. */
        built: { type: 'boolean' }
    }
});

const CHANGES = ['add', 'stop', 'kill'];
if (option.change && !CHANGES.includes(option.change)) throw new Error(`--change is one of ${CHANGES.join(', ')}`);

/** What programs need to run at all. The rest stays out: a shell can hold the keys of the live servers. */
const NEEDED = /^(path|pathext|systemroot|systemdrive|comspec|temp|tmp|tmpdir|home|userprofile|appdata|localappdata)$/i;
const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => NEEDED.test(name)));

function localUrl(name, example) {
    const url = new URL(process.env[name] ?? example);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.searchParams.has('host')) throw new Error(`${name} has to be on this computer`);
    return url;
}
const database = localUrl('LOAD_DATABASE_URL', 'postgresql://postgres@127.0.0.1:5432/load_try');
if (!/^\/load[a-z0-9_]*$/.test(database.pathname)) throw new Error('The name of the database has to start with "load"');
const redis = localUrl('LOAD_REDIS_URL', 'redis://127.0.0.1:6379/7');

/** Makes the database the first time. Later runs use it again, so it grows. */
function prepareDatabase() {
    const db = path.join(ROOT, 'packages/db'), prisma = createRequire(path.join(db, 'package.json')).resolve('prisma/build/index.js');
    const run = (args, input) => execFileSync(process.execPath, [prisma, ...args], { cwd: WORK, env: { ...plainEnv, DATABASE_URL: database.href }, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    const server = new URL(database);
    server.pathname = '/postgres';
    let isNew = true;
    try {
        run(['db', 'execute', '--stdin', '--url', server.href], `CREATE DATABASE "${database.pathname.slice(1)}"`);
    } catch (e) {
        if (!/already exists/.test(e.stderr)) throw new Error(e.stderr);
        isNew = false;
    }
    run(['migrate', 'deploy', '--schema', path.join(db, 'prisma/schema.prisma')]);
    // Rooms have the same channel in Redis for everybody who uses it, so they get numbers of their own
    if (isNew) run(['db', 'execute', '--stdin', '--url', database.href], `ALTER SEQUENCE "Room_id_seq" RESTART WITH ${randomInt(1_000_000, 1_000_000_000)}`);
}

function build(app) {
    const from = path.join(ROOT, 'apps', app), to = path.join(WORK, app);
    if (option.built && existsSync(path.join(to, 'dist/index.js'))) return;
    mkdirSync(to, { recursive: true });
    rmSync(path.join(to, 'dist'), { recursive: true, force: true });
    const tsc = createRequire(path.join(from, 'package.json')).resolve('typescript/bin/tsc');
    const { status } = spawnSync(process.execPath, [tsc, '-p', from, '--outDir', path.join(to, 'dist'), '--declaration', 'false', '--declarationMap', 'false'], { stdio: 'inherit', env: plainEnv });
    if (status !== 0) throw new Error(`Could not build ${app}`);
    cpSync(path.join(from, 'package.json'), path.join(to, 'package.json'));
    if (!existsSync(path.join(to, 'node_modules'))) symlinkSync(path.join(from, 'node_modules'), path.join(to, 'node_modules'), 'junction');
}

/** Ports that nobody uses. All are open at the same time, so that none is given twice. */
async function freePorts(count) {
    const servers = await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
        const server = net.createServer().once('error', reject).listen(0, () => resolve(server));
    })));
    const ports = servers.map(server => server.address().port);
    await Promise.all(servers.map(server => new Promise(done => server.close(done))));
    return ports;
}

const sleep = ms => new Promise(done => setTimeout(done, ms));
const module = file => pathToFileURL(path.join(HERE, file)).href;

/** Empty and not left out: then an .env file cannot fill them in. Nothing outside this computer is used. */
const OFF = Object.fromEntries([
    'ANTHROPIC_API_KEY', 'BREVO_API_KEY', 'BREVO_API_URL', 'EMAIL_FROM', 'REMINDER_SECRET', 'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET',
    'STREAM_API_KEY', 'STREAM_API_SECRET', 'AWS_REGION', 'EMAIL_PROVIDER', 'REMINDER_QUEUE_ARN', 'REMINDER_ROLE_ARN', 'RABBITMQ_URL', 'KAFKA_BROKERS',
    'R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'SENTRY_DSN'
].map(name => [name, '']));

const logs = path.join(WORK, 'logs');

/** Starts one copy. It answers on its port when `ready` is done. */
function start(app, number, port, metricsPort, publicKey) {
    const name = `${app}-${number}`, log = openSync(path.join(logs, `${name}.log`), 'w');
    const env = {
        ...plainEnv, ...OFF, NODE_ENV: 'production', CODE_RUNNER_URL: 'off', CLERK_SECRET_KEY: 'sk_test_load', SITE_URL: 'http://localhost:1',
        PORT: String(port), METRICS_PORT: String(metricsPort), DATABASE_URL: database.href, REDIS_URL: option['without-redis'] ? '' : redis.href,
        LOAD_TEST_PUBLIC_KEY_FILE: publicKey
    };
    const child = spawn(process.execPath, ['--import', module('local/child.mjs'), '--import', module('login/test-key.mjs'), path.join(WORK, app, 'dist/index.js')],
        // The servers read an .env file from their folder, and here is none
        { cwd: logs, env, stdio: ['ignore', log, log, 'ipc'] });
    closeSync(log);
    const copy = { app, name, port, metricsPort, child, ended: () => child.exitCode !== null || child.signalCode !== null };
    copy.ready = (async () => {
        for (const end = Date.now() + 60_000; Date.now() < end && !copy.ended(); await sleep(200)) {
            if (await fetch(`http://127.0.0.1:${port}/health`).then(res => res.ok, () => false)) return;
        }
        throw new Error(`${name} did not start:\n${readFileSync(path.join(logs, `${name}.log`), 'utf8').slice(-2_000)}`);
    })();
    return copy;
}

/** CPU, memory and connections of a copy, as Prometheus reads them in the cluster. */
async function measure(copy) {
    const text = await fetch(`http://127.0.0.1:${copy.metricsPort}/metrics`).then(res => res.text(), () => null);
    if (!text) return null;
    const value = name => Number(new RegExp(`^${name}(?:\\{[^}]*\\})? (\\S+)`, 'm').exec(text)?.[1] ?? NaN);
    const now = { at: Date.now(), cpu: value('process_cpu_seconds_total') };
    const before = copy.before;
    copy.before = now;
    return before && {
        cpu: Math.round((now.cpu - before.cpu) / (now.at - before.at) * 1_000_000), memory: Math.round(value('process_resident_memory_bytes') / 2 ** 20),
        connections: value('quickdraw_ws_connections'), lag: Math.round(value('nodejs_eventloop_lag_p99_seconds') * 1_000)
    };
}

/** Ten rows for each copy, also after a long run: the average of the CPU, and the most of everything else. */
function inShort(table) {
    const longest = Math.max(...table.map(row => row.seconds)), slice = Math.max(5, longest / 10), rows = new Map();
    for (const row of table) {
        const part = Math.ceil(row.seconds / slice), key = `${row.copy} ${part}`;
        if (!rows.has(key)) rows.set(key, []);
        rows.get(key).push(row);
    }
    return [...rows.values()].map(all => {
        const most = name => Math.max(...all.map(row => row[name])), connections = most('connections');
        return {
            copy: all[0].copy, 'until second': most('seconds'), cpu: Math.round(all.reduce((sum, row) => sum + row.cpu, 0) / all.length),
            memory: most('memory'), connections: Number.isNaN(connections) ? '' : connections, lag: most('lag')
        };
    }).sort((a, b) => (a.copy < b.copy ? -1 : a.copy > b.copy ? 1 : a['until second'] - b['until second']));
}

const copies = [];
async function main() {
    mkdirSync(WORK, { recursive: true });
    prepareDatabase();
    APPS.forEach(build);
    rmSync(logs, { recursive: true, force: true });
    mkdirSync(logs, { recursive: true });
    // More than anybody needs here: the API test takes from the other end
    const { logins, publicKey } = makeLogins(2 * Number(option.people ?? 20) + 200, WORK);

    const count = Number(option.copies), ports = await freePorts(4 * (count + 1));
    const startOne = (app, i) => {
        const copy = start(app, i + 1, ports.pop(), ports.pop(), publicKey);
        copies.push(copy);
        return copy;
    };
    const servers = APPS.flatMap(app => Array.from({ length: count }, (_, i) => startOne(app, i)));
    // The addresses are fixed when k6 starts, so a copy that joins later is in the list from the start
    const later = option.change === 'add' ? APPS.map(app => ({ app, port: ports.pop(), metricsPort: ports.pop() })) : [];
    await Promise.all(servers.map(server => server.ready));

    const addresses = (app, scheme) => [...servers, ...later].filter(copy => copy.app === app).map(copy => `${scheme}://127.0.0.1:${copy.port}`).join();
    const settings = {
        PROFILE: option.profile, PEOPLE: option.people, TIME: option.time, STEPS: option.steps,
        WS_URLS: addresses('ws-backend', 'ws'), API_URLS: addresses('http-backend', 'http'), LOGINS: logins
    };
    const k6 = spawn(process.env.K6 ?? 'k6', [
        // k6 would tell its makers about each run, and could load more programs
        'run', '--no-usage-report', '--quiet', ...Object.entries(settings).flatMap(([name, value]) => (value === undefined ? [] : ['-e', `${name}=${value}`])), path.resolve(HERE, script)
    ], { env: { ...plainEnv, K6_AUTO_EXTENSION_RESOLUTION: 'false' }, stdio: 'inherit' });
    const done = new Promise((resolve, reject) => { k6.once('error', reject); k6.once('exit', code => resolve(code ?? 1)); });
    copies.push({ name: 'k6', child: k6, ended: () => k6.exitCode !== null });

    const table = [];
    let running = true, began = Date.now(), changed = !option.change;
    const watching = (async () => {
        while (running) {
            await sleep(5_000);
            if (!running) return;
            const seconds = Math.round((Date.now() - began) / 1_000);
            for (const copy of copies.filter(copy => copy.app && !copy.ended())) {
                const now = await measure(copy);
                if (now) table.push({ seconds, copy: copy.name, ...now });
            }
            if (changed || seconds < 25) continue;
            changed = true;
            if (option.change === 'add') {
                for (const { app, port, metricsPort } of later) copies.push(start(app, count + 1, port, metricsPort, publicKey));
            } else {
                // Both kinds of server at once would hide which of them lost something
                const last = servers.filter(copy => copy.app === (script === 'api.js' ? 'http-backend' : 'ws-backend')).at(-1);
                last.stopped = true;
                if (option.change === 'kill') last.child.kill('SIGKILL');
                else last.child.send('stop');
            }
            console.log(`---- ${seconds} seconds: ${option.change} ----`);
        }
    })();
    const code = await done;
    running = false;
    await watching;

    console.log('\nThe servers on THIS computer. Says nothing about AWS. CPU in thousandths of a core, memory in MB, lag in ms.');
    console.table(inShort(table));
    for (const copy of copies.filter(copy => copy.app)) {
        if (copy.ended() && !copy.stopped) { console.log(`${copy.name} stopped by itself`); process.exitCode = 1; }
        const lines = readFileSync(path.join(logs, `${copy.name}.log`), 'utf8').split('\n').filter(line => /error|warn|fail|could not/i.test(line) && !/TYPELESS|To eliminate/.test(line));
        if (lines.length) console.log(`${copy.name}: ${lines.length} lines about problems, the first ones:\n  ${[...new Set(lines)].slice(0, 5).join('\n  ').slice(0, 1_500)}`);
    }
    console.log(code === 0 ? '\nPassed' : `\nFailed: k6 ended with ${code}${code === 99 ? ', a limit was crossed' : ''}`);
    process.exitCode ||= code;
}

try {
    await main();
} catch (e) {
    console.error(e.message);
    process.exitCode = 1;
} finally {
    for (const copy of copies) if (!copy.ended()) copy.child.kill('SIGKILL');
}
