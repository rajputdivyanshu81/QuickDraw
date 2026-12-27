/**
 * Copies a whole database into an empty one, with pg_dump and pg_restore, and compares the two afterwards. The
 * direction does not matter: Neon to RDS, or back. See docs/runbooks/move-servers.md.
 *
 *   node packages/db/scripts/copy-database.ts --from "postgresql://USER@HOST/DATABASE" --to "postgresql://USER@HOST/DATABASE"
 *   --look       only looks at both, and changes nothing
 *   --practice   the old one may still be in use. The copy is then only good for trying.
 *   --tools DIR  the folder with pg_dump and pg_restore, if the terminal does not find them
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { compareDatabases, printComparison, type Comparison } from '#compare-databases';
import { Stop, askPassword, confirmName, forTools, options, readAddress, sameDatabase, shown, start, withDatabase, withoutRows, type Address } from '#connect';
import { isFrozen } from '#freeze-database';

const MB = 1024 * 1024;
/** What one branch of a free Neon project holds. https://neon.com/docs/introduction/plans, read in December 2026 */
const NEON_FREE_MB = 1024;

export interface Look { version: number; megabytes: number; tables: number; frozen: boolean; extensions: string[]; otherSchemas: string[]; waitingEmails: number; awsReminders: number }

export async function look(db: PrismaClient): Promise<Look> {
    const [row] = await db.$queryRawUnsafe<{ version: number; bytes: bigint; tables: bigint; extensions: string[] | null; others: string[] | null }[]>(`
        SELECT current_setting('server_version_num')::int / 10000 AS "version", pg_database_size(current_database()) AS "bytes",
            (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'S')) AS "tables",
            (SELECT array_agg(extname::text ORDER BY extname) FROM pg_extension WHERE extname <> 'plpgsql') AS "extensions",
            (SELECT array_agg(DISTINCT n.nspname::text) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE c.relkind IN ('r', 'p') AND n.nspname <> 'public' AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_') AS "others"`);
    // Both are only there with the newest tables
    const count = async (table: string, where: string) => {
        const [found] = await db.$queryRawUnsafe<{ there: boolean }[]>(`SELECT to_regclass('public."${table}"') IS NOT NULL AS "there"`);
        return found!.there ? Number((await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${table}" WHERE ${where}`))[0]!.n) : 0;
    };
    return {
        waitingEmails: await count('EmailTask', 'true'),
        awsReminders: await count('Interview', `"reminderBatch" LIKE 'aws-%' AND "startsAt" > now()`),
        version: row!.version, megabytes: Math.ceil(Number(row!.bytes) / MB), tables: Number(row!.tables),
        frozen: await isFrozen(db), extensions: row!.extensions ?? [], otherSchemas: row!.others ?? []
    };
}

function tool(folder: string | undefined, name: string, args: string[], env?: NodeJS.ProcessEnv): string {
    const result = spawnSync(folder ? join(folder, name) : name, args, { encoding: 'utf8', env, maxBuffer: 64 * MB });
    if (result.error) throw new Stop(`${name} was not found. Install the PostgreSQL tools, or say where they are: --tools "C:/Program Files/PostgreSQL/17/bin"`);
    if (result.status !== 0) throw new Stop(`${name} failed:\n${withoutRows(result.stderr.trim())}`);
    return result.stdout;
}

/** What stops a copy, in words for the person */
export function problems(from: Look, to: Look, tools: number, target: Address, practice: boolean): string[] {
    const found: string[] = [];
    if (to.tables) found.push('The new database is not empty. Make a new, empty one, so that nothing is mixed or lost.');
    if (to.version < from.version) found.push(`The new one has PostgreSQL ${to.version} and the old one ${from.version}. A copy into an older version can fail, so make one with version ${from.version}.`);
    if (tools < from.version || tools < to.version) found.push(`pg_dump has version ${tools}. It must be at least ${Math.max(from.version, to.version)}.`);
    if (!from.frozen && !practice) found.push('The old database is not frozen, so what people save during the copy would be lost. Freeze it first, or add --practice to only try.');
    if (from.waitingEmails && !practice) found.push(`${from.waitingEmails} emails are still waiting to be sent (EmailTask). Only the worker can send them, so let it finish first.`);
    if (to.frozen) found.push('The new database is frozen, so nothing can be written into it.');
    if (target.host.endsWith('.neon.tech') && from.megabytes > NEON_FREE_MB * 0.9) found.push(`The old one has ${from.megabytes} MB, and Neon keeps ${NEON_FREE_MB} MB for free. It would not fit, or be full at once.`);
    return found;
}

/** What the version of each side means for the way back */
export function notes(from: Look, to: Look): string[] {
    return [
        ...(to.version > from.version ? [`The new one has PostgreSQL ${to.version} and the old one ${from.version}. The way back may then not work, because it goes into an older version.`] : []),
        ...(from.awsReminders ? [`${from.awsReminders} interviews have their reminders at EventBridge of AWS. When you leave AWS, follow the step about reminders in the guide.`] : []),
        ...(from.extensions.length ? [`These extensions are not copied, because QuickDraw needs none: ${from.extensions.join(', ')}`] : []),
        ...(from.otherSchemas.length ? [`Only the schema "public" is copied. These are not: ${from.otherSchemas.join(', ')}`] : [])
    ];
}

export async function copyDatabase(from: Address, to: Address, { tools, practice = false }: { tools?: string; practice?: boolean } = {}): Promise<Comparison> {
    return withDatabase(from, a => withDatabase(to, async b => {
        const found = problems(await look(a), await look(b), toolVersion(tools), to, practice);
        if (found.length) throw new Stop(`Nothing was copied.\n- ${found.join('\n- ')}`);

        // It holds everything about everybody, so it is deleted in any case
        const folder = mkdtempSync(join(tmpdir(), 'quickdraw-copy-'));
        // Ctrl+C ends pg_dump or pg_restore. Without this it would end us too, before the file is deleted.
        const stay = () => {};
        process.on('SIGINT', stay);
        try {
            const file = join(folder, 'all.dump'), list = join(folder, 'list.txt');
            const source = forTools(from), target = forTools(to);
            console.log('\nReading the old database ...');
            tool(tools, 'pg_dump', ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', '--no-password', `--file=${file}`, `--dbname=${source.conninfo}`], source.env);
            console.log(`    ${Math.ceil(statSync(file).size / MB)} MB`);
            // Every database has this schema from the start, and making it again is an error
            const lines = tool(tools, 'pg_restore', ['--list', file]).split(/\r?\n/).filter(line => !/ (SCHEMA|COMMENT|ACL) - (SCHEMA )?public /.test(line));
            writeFileSync(list, lines.join('\n'));
            console.log('Writing the new one ...');
            // All or nothing: after an error the new database is empty again
            tool(tools, 'pg_restore', ['--no-owner', '--no-privileges', '--no-password', '--single-transaction', '--exit-on-error', `--use-list=${list}`, `--dbname=${target.conninfo}`, file], target.env);
        } finally {
            rmSync(folder, { recursive: true, force: true });
            process.off('SIGINT', stay);
        }
        // Without this the first questions are slow, because the new server knows nothing about the tables
        await b.$executeRawUnsafe('ANALYZE');
        console.log('Comparing ...');
        return compareDatabases(a, b);
    }));
}

const toolVersion = (folder: string | undefined) => Number(/(\d+)/.exec(tool(folder, 'pg_dump', ['--version']))?.[1]);

await start(import.meta.url, async () => {
    const { values } = options({ from: { type: 'string' }, to: { type: 'string' }, tools: { type: 'string' }, look: { type: 'boolean' }, practice: { type: 'boolean' } });
    let from = readAddress(values.from, '--from'), to = readAddress(values.to, '--to');
    if (sameDatabase(from, to)) throw new Stop('--from and --to are the same database.');
    console.log(`Old: ${shown(from)}\nNew: ${shown(to)}`);
    if (!values.look) await confirmName(to, 'Everything goes into this database:');
    from = await askPassword(from);
    to = await askPassword(to);
    if (values.look) {
        const [a, b] = await withDatabase(from, one => withDatabase(to, async two => [await look(one), await look(two)] as const));
        for (const [name, side] of [['Old', a], ['New', b]] as const) {
            console.log(`\n${name}: PostgreSQL ${side.version}, ${side.megabytes} MB, ${side.tables ? `${side.tables} tables and counters` : 'empty'}${side.frozen ? ', frozen' : ''}`);
        }
        const found = problems(a, b, toolVersion(values.tools), to, false);
        for (const line of [...notes(a, b), ...found]) console.log(`- ${line}`);
        if (!found.length) console.log('\nReady to copy.');
        return;
    }
    const started = Date.now();
    const result = await copyDatabase(from, to, { tools: values.tools, practice: values.practice });
    printComparison(result);
    console.log(`It took ${Math.ceil((Date.now() - started) / 1000)} seconds.`);
    if (values.practice) console.log('People could write into the old one meanwhile, so small differences are normal here.');
    if (!result.same) process.exitCode = 1;
});
