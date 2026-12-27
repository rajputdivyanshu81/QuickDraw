import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { checkLocalDatabase } from './local-only.mjs';
import { PRISMA, ROOT, plainEnv } from './paths.mjs';

const SCHEMA = path.join(ROOT, 'packages/db/prisma/schema.prisma');

/** Deletes the database, and makes it again with the migrations that production gets. */
export function freshDatabase(address: string) {
    const url = checkLocalDatabase(address);
    // An address from the environment is stronger than one from an .env file
    const prisma = (args: string[], input?: string) => execFileSync(process.execPath, [PRISMA, ...args], { env: { ...plainEnv(), DATABASE_URL: url }, input, encoding: 'utf8' });

    const all = new URL(url), name = all.pathname.slice(1);
    all.pathname = '/postgres';
    // One at a time: PostgreSQL does not do this together with something else
    for (const sql of [`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`, `CREATE DATABASE "${name}"`]) prisma(['db', 'execute', '--stdin', '--url', all.href], sql);
    prisma(['migrate', 'deploy', '--schema', SCHEMA]);
    // Rooms share their channels in Redis with every other server that uses the same Redis, so they get numbers of their own
    prisma(['db', 'execute', '--stdin', '--url', url], `ALTER SEQUENCE "Room_id_seq" RESTART WITH ${randomInt(1_000_000, 1_000_000_000)}`);
}
