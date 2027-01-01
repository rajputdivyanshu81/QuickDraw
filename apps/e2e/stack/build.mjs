// Builds what the tests run: the two servers as they go to production, and the site with the pretended login.
// With E2E_LIVEKIT_URL also the AI interviewer.
//
// The site is built in a copy (.site), for three reasons. The pretended login is never near the real site, the build
// of the real site is not overwritten, and Next does not read an .env file that points at the live servers.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { E2E, NEXT, ROOT, SITE, SITE_COPY, plainEnv } from './paths.mjs';

const LEFT_OUT = /^(node_modules|\.next|\.turbo|\.vercel|dist|\.env.*|dev\.env|.*\.tsbuildinfo|.*\.test\.tsx?)$/;

/** @param {string[]} folders */
function hashOf(...folders) {
    const hash = createHash('sha256');
    /** @param {string} file */
    const add = file => hash.update(path.relative(ROOT, file)).update(readFileSync(file));
    /** @param {string} folder */
    const walk = folder => {
        for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            if (LEFT_OUT.test(entry.name)) continue;
            const full = path.join(folder, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.isFile()) add(full);
        }
    };
    folders.forEach(walk);
    add(path.join(ROOT, 'pnpm-lock.yaml'));
    add(path.join(E2E, 'stack/build.mjs'));
    add(path.join(E2E, 'stack/site.config.ts'));
    return hash.digest('hex');
}

/**
 * Builds only when something changed since the last time.
 * @param {string} name @param {string[]} results @param {string} hash @param {() => void} build
 */
function unlessBuilt(name, results, hash, build) {
    const mark = path.join(SITE_COPY, `built-${name}`);
    if (existsSync(mark) && readFileSync(mark, 'utf8') === hash && results.every(file => existsSync(file))) return console.log(`The ${name} did not change since the last build.`);
    rmSync(mark, { force: true });
    build();
    writeFileSync(mark, hash);
}

/** @param {string} command @param {string[]} args @param {import('node:child_process').SpawnSyncOptions} options */
function run(command, args, options) {
    const { status, error } = spawnSync(command, args, { stdio: 'inherit', ...options });
    if (error || status !== 0) {
        console.error(error ?? `${command} ${args.join(' ')} ended with ${status}`);
        process.exit(1);
    }
}

function copySite() {
    for (const name of readdirSync(SITE_COPY)) {
        // The cache makes the next build quick. The link is taken away as a link, not what it leads to.
        if (name !== '.next' && name !== 'node_modules' && !name.startsWith('built-')) rmSync(path.join(SITE_COPY, name), { recursive: true });
    }
    cpSync(SITE, SITE_COPY, { recursive: true, preserveTimestamps: true, filter: from => from === SITE || !LEFT_OUT.test(path.basename(from)) });
    const modules = path.join(SITE_COPY, 'node_modules');
    if (!existsSync(modules)) symlinkSync(path.join(SITE, 'node_modules'), modules, 'junction');

    cpSync(path.join(E2E, 'pretend-clerk'), path.join(SITE_COPY, 'pretend-clerk'), { recursive: true });
    renameSync(path.join(SITE_COPY, 'next.config.ts'), path.join(SITE_COPY, 'product.config.ts'));
    cpSync(path.join(E2E, 'stack/site.config.ts'), path.join(SITE_COPY, 'next.config.ts'));

    // Vercel serves this file next to the site. It counts visitors.
    const counter = path.join(SITE_COPY, 'public/_vercel/insights');
    mkdirSync(counter, { recursive: true });
    writeFileSync(path.join(counter, 'script.js'), '');
}

mkdirSync(SITE_COPY, { recursive: true });

const packages = path.join(ROOT, 'packages');
const servers = ['http-backend', 'ws-backend'].map(name => path.join(ROOT, 'apps', name));
unlessBuilt('servers', servers.map(server => path.join(server, 'dist/index.js')), hashOf(...servers, packages), () => {
    // pnpm is a script on Windows, which only starts in a shell
    run('pnpm', ['--filter', 'http-backend', '--filter', 'ws-backend', 'run', 'build'], { cwd: ROOT, shell: process.platform === 'win32' });
});
const agent = path.join(ROOT, 'apps/ai-interviewer-agent');
if (process.env.E2E_LIVEKIT_URL) unlessBuilt('AI interviewer', [path.join(agent, 'dist/agent.js')], hashOf(agent), () => {
    run('pnpm', ['--filter', 'ai-interviewer-agent', 'run', 'build'], { cwd: ROOT, shell: process.platform === 'win32' });
});
const usedBySite = [path.join(packages, 'common'), path.join(packages, 'monitoring')];
unlessBuilt('site', [path.join(SITE_COPY, '.next/BUILD_ID')], hashOf(SITE, path.join(E2E, 'pretend-clerk'), ...usedBySite), () => {
    copySite();
    run(process.execPath, [NEXT, 'build'], { cwd: SITE_COPY, env: { ...plainEnv(), NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', NODE_OPTIONS: '--max-old-space-size=1536' } });
});
