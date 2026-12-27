import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** With a large drive letter: Next builds pages that crash when it starts from "c:\". */
const fromHere = (/** @type {string} */ to) => fileURLToPath(new URL(to, import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase());

export const E2E = fromHere('..');
export const ROOT = fromHere('../../..');
export const SITE = path.join(ROOT, 'apps/excelidraw-frontend');
export const SITE_COPY = path.join(E2E, '.site');
export const LOGS = path.join(E2E, 'logs');
export const NEXT = createRequire(path.join(SITE, 'package.json')).resolve('next/dist/bin/next');
export const PRISMA = createRequire(path.join(ROOT, 'packages/db/package.json')).resolve('prisma/build/index.js');

/** What programs need to run at all. Everything else stays out: a shell can hold the keys of the live servers. */
const NEEDED = /^(path|pathext|systemroot|systemdrive|comspec|temp|tmp|tmpdir|home|userprofile|appdata|localappdata|https?_proxy|no_proxy|ci)$/i;
export const plainEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => NEEDED.test(name)));
