/**
 * Real databases for the tests. They run only when both of these are set, and only on this computer:
 *   MOVE_TEST_SERVER=postgresql://postgres@127.0.0.1:5432    makes and DELETES the databases move_a, move_b and move_c there
 *   MOVE_TEST_TOOLS=C:/Program Files/PostgreSQL/17/bin       the folder with psql, pg_dump and pg_restore
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forTools, readAddress, withDatabase, type Address } from '#connect';

export const TOOLS = process.env.MOVE_TEST_TOOLS ?? '';
const server = process.env.MOVE_TEST_SERVER;
export const hasServer = !!server && !!TOOLS;
export const SCRIPTS = fileURLToPath(new URL('.', import.meta.url));

export type Name = 'move_a' | 'move_b' | 'move_c';
export function addressOf(name: Name | 'postgres'): Address {
    const address = readAddress(`${server}/${name}`);
    if (address.host !== '127.0.0.1') throw new Error('Tests delete databases, so they run only on 127.0.0.1');
    return address;
}

export async function emptyDatabase(name: Name) {
    await withDatabase(addressOf('postgres'), async db => {
        await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
        await db.$executeRawUnsafe(`CREATE DATABASE ${name}`);
    });
}

function psql(address: Address, ...args: string[]) {
    const { conninfo, env } = forTools(address);
    const result = spawnSync(join(TOOLS, 'psql'), ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', conninfo, ...args], { encoding: 'utf8', env });
    if (result.status !== 0) throw new Error(result.stderr || String(result.error));
}

/** Without the Prisma command: that one reads .env files, and they can point at the live database. */
export function runMigrations(address: Address) {
    const folder = join(SCRIPTS, '../prisma/migrations');
    const names = readdirSync(folder, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
    psql(address, ...names.flatMap(name => ['-f', join(folder, name, 'migration.sql')]));
}

export async function migratedDatabase(name: Name) {
    await emptyDatabase(name);
    runMigrations(addressOf(name));
}

/** Starts a script as a person does, and types these lines. */
export function type(script: string, args: string[], lines: string[]) {
    const result = spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { encoding: 'utf8', env: { ...process.env, MOVE_TEST_ANSWERS: 'yes' }, input: lines.map(line => `${line}\n`).join('') });
    return { code: result.status, out: result.stdout + result.stderr };
}

/** Runs the Prisma command as our servers do at their start, against this database and no other. */
export function deployMigrations(name: Name): string {
    const env = { ...process.env, DATABASE_URL: `${server}/${name}` };
    const result = spawnSync(process.execPath, [join(SCRIPTS, '../node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', join(SCRIPTS, '../prisma/schema.prisma')], { encoding: 'utf8', env, cwd: SCRIPTS });
    // It says where it is connected. Without this proof the test must not go on.
    if (!result.stdout.includes('at "127.0.0.1:')) throw new Error('Prisma did not use the test database');
    return result.stdout + result.stderr;
}

export const textOf = (name: Name) => `${server}/${name}`;
