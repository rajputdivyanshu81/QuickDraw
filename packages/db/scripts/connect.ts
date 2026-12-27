/**
 * What all scripts in this folder share: which database, its password, and the question before anything changes.
 * They never look at DATABASE_URL or an .env file, because those point at the live database.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

/** Something the person has to know or do. Shown without a stack. */
export class Stop extends Error {}

export interface Address { host: string; port: string; user: string; password: string; name: string; params: URLSearchParams }

const isLocal = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

/** The password is refused here: a terminal remembers what was typed, and other programs can see it. */
export function readAddress(text: string | undefined, option = '--database'): Address {
    if (!text) throw new Stop(`Say which database: ${option} "postgresql://USER@HOST/DATABASE"`);
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        throw new Stop(`${option} is not an address. It looks like this: postgresql://USER@HOST/DATABASE`);
    }
    const name = decodeURIComponent(url.pathname.slice(1));
    if (!/^postgres(ql)?:$/.test(url.protocol) || !url.hostname || !url.username || !name) {
        throw new Stop(`${option} is not complete. It looks like this: postgresql://USER@HOST/DATABASE`);
    }
    if (url.password) throw new Stop(`Take the password out of ${option}: remove everything from the : after the user name up to the @. The script asks for it.`);
    // A pooler gives each question another connection. Locks, settings and pg_dump need one that stays.
    if (url.hostname.split('.')[0]!.endsWith('-pooler')) throw new Stop(`${option} goes through the pooler of Neon. Take "-pooler" out of the address.`);
    const params = new URLSearchParams(url.searchParams);
    // Only Prisma knows these
    for (const own of ['schema', 'pgbouncer', 'connection_limit', 'pool_timeout', 'connect_timeout']) params.delete(own);
    if (!isLocal(url.hostname) && !params.has('sslmode')) params.set('sslmode', 'require');
    return { host: url.hostname, port: url.port || '5432', user: decodeURIComponent(url.username), password: '', name, params };
}

/** Without the password, so it can be shown. */
export const shown = ({ host, port, user, name }: Address) => `${name} on ${host}:${port}, as ${user}`;

export const sameDatabase = (a: Address, b: Address) => a.host === b.host && a.port === b.port && a.name === b.name;

function urlOf({ host, port, user, password, name, params }: Address): string {
    const url = new URL(`postgresql://${host}:${port}/${encodeURIComponent(name)}?${params}`);
    url.username = encodeURIComponent(user);
    url.password = encodeURIComponent(password);
    // One connection, so that what we set stays set
    url.searchParams.set('connection_limit', '1');
    // A database of Neon that sleeps needs some seconds
    url.searchParams.set('connect_timeout', '30');
    return url.href;
}

export async function withDatabase<T>(address: Address, work: (db: PrismaClient) => Promise<T>): Promise<T> {
    const db = new PrismaClient({ datasourceUrl: urlOf(address), log: [] });
    try {
        const [row] = await db.$queryRawUnsafe<{ name: string }[]>('SELECT current_database()::text AS "name"');
        // The program that talks to the database can read settings of its own. This proves that it used ours.
        if (row?.name !== address.name) throw new Stop('This is not the database you named. Nothing was changed.');
        return await work(db);
    } finally {
        await db.$disconnect();
    }
}

/** For pg_dump and pg_restore: the address without the password, and the password where only they see it. */
export function forTools({ host, port, user, password, name, params }: Address) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG') && key !== 'DATABASE_URL'));
    const conninfo = Object.entries({ host: host.replace(/[[\]]/g, ''), port, user, dbname: name, ...Object.fromEntries(params) })
        .map(([key, value]) => `${key}='${value.replace(/[\\']/g, '\\$&')}'`).join(' ');
    return { conninfo, env: { ...env, ...(password && { PGPASSWORD: password }) } };
}

/** Lines that were sent by another program, for the tests. */
let piped: AsyncIterator<string> | undefined;

interface Terminal { input: NodeJS.ReadableStream & { isTTY?: boolean }; output: NodeJS.WritableStream }

/** `hidden`: nothing appears while typing. */
export async function ask(question: string, hidden = false, { input, output }: Terminal = { input: process.stdin, output: process.stdout }): Promise<string> {
    if (!input.isTTY) {
        // The window of Git Bash is no real terminal for Node. It would show the password while it is typed.
        if (hidden && process.env.MOVE_TEST_ANSWERS !== 'yes') throw new Stop('This window would show your password. Open PowerShell, or the terminal in VS Code, and start the same command there.');
        output.write(question);
        piped ??= createInterface({ input })[Symbol.asyncIterator]();
        const { value, done } = await piped.next();
        output.write('\n');
        return done ? '' : String(value);
    }
    // Whatever readline writes while someone types goes nowhere, so nothing can slip through
    let silent = false;
    const screen = new Writable({ write: (chunk, _encoding, done) => { if (!silent) output.write(chunk as Buffer); done(); } });
    const reader = createInterface({ input, output: screen, terminal: true });
    try {
        return await new Promise<string>((resolve, reject) => {
            reader.on('SIGINT', () => reject(new Stop('Stopped. Nothing was changed.')));
            reader.question(question, resolve);
            silent = hidden;
        });
    } finally {
        reader.close();
        if (hidden) output.write('\n');
    }
}

export async function askPassword(address: Address): Promise<Address> {
    return { ...address, password: await ask(`Password of ${address.user} on ${address.host} (you will not see it, Enter if there is none): `, true) };
}

export async function confirmName(address: Address, what: string): Promise<void> {
    // On Neon every database is called neondb, and only the host tells a copy from the live one
    console.log(`\n${what}\n    database  ${address.name}\n    host      ${address.host}:${address.port}\n    user      ${address.user}`);
    const typed = await ask(`Is this the right host? Then type the name of the database to go on (${address.name}): `);
    if (typed.trim() !== address.name) throw new Stop('That is not its name. Nothing was changed.');
}

/** Errors of the database repeat the row, and that can be an address of a person. */
export function withoutRows(message: string): string {
    return message.replace(/=\([^)]*\)/g, '=(…)').replace(/Failing row contains[^\n]*/g, 'Failing row …').replace(/:\/\/[^@\s]*@/g, '://…@');
}

export function options<T extends NonNullable<ParseArgsConfig['options']>>(known: T, args = process.argv.slice(2)) {
    try {
        return parseArgs({ args, options: known, allowPositionals: true });
    } catch (e) {
        throw new Stop((e as Error).message);
    }
}

/** Runs `main` when the file is started, and not when a test loads it. */
export async function start(file: string, main: () => Promise<void>): Promise<void> {
    // Windows writes the letter of a drive small or large, as it likes
    if (!process.argv[1] || pathToFileURL(process.argv[1]).href.toLowerCase() !== file.toLowerCase()) return;
    try {
        await main();
    } catch (e) {
        console.error(`\n${e instanceof Stop ? e.message : withoutRows(e instanceof Error ? e.message : String(e))}`);
        process.exitCode = 1;
    }
    // A question that is still open would keep the script running
    process.stdin.unref?.();
}
