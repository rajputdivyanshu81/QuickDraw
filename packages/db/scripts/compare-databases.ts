/**
 * Says whether two databases hold the same. It only reads. It shows names of tables and numbers, and never what is
 * in a row. See docs/runbooks/move-servers.md.
 *
 *   node packages/db/scripts/compare-databases.ts --a "postgresql://USER@HOST/DATABASE" --b "postgresql://USER@HOST/DATABASE"
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { Stop, askPassword, options, readAddress, sameDatabase, shown, start, withDatabase } from '#connect';

type Sql = Prisma.TransactionClient;

interface Table { rows: number; sum: string }
export interface Snapshot {
    tables: Map<string, Table>;
    /** Columns, constraints, indexes and enums, one line each */
    parts: Set<string>;
    /** Counters that would give out a number that is taken: name -> how far behind */
    behind: Map<string, number>;
    counters: Map<string, string>;
}
export interface Difference {
    table: string; a: number; b: number;
    /** Not for a table without a key, or a very large one */
    rows?: { onlyA: number; onlyB: number; changed: number };
}
export interface Comparison {
    tables: number; rows: number; differences: Difference[];
    onlyInA: string[]; onlyInB: string[];
    behindInA: string[]; behindInB: string[];
    counters: string[];
    same: boolean;
}

/** More rows than this are only counted, because their sums would need too much memory here. */
const MAX_ROWS = 500_000;
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The same text for the same row on every server. The columns are sorted, because their order can differ. */
const rowText = (columns: string[]) => `ROW(${[...columns].sort().map(c => `t.${quoted(c)}`).join(', ')})::text`;

/** Everything is read from one moment, also when someone writes meanwhile. */
export async function reading<T>(db: PrismaClient, work: (tx: Sql) => Promise<T>): Promise<T> {
    return db.$transaction(async tx => {
        await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
        // How a server writes dates, numbers and bytes as text must not matter
        for (const setting of ["timezone = 'UTC'", "datestyle = 'ISO, YMD'", "intervalstyle = 'postgres'", "bytea_output = 'hex'", 'extra_float_digits = 1']) {
            await tx.$executeRawUnsafe(`SET LOCAL ${setting}`);
        }
        return work(tx);
    }, { maxWait: 30_000, timeout: 60 * 60_000 });
}

async function columnsOf(db: Sql): Promise<Map<string, string[]>> {
    const rows = await db.$queryRawUnsafe<{ table: string; columns: string[] }[]>(`
        SELECT t.relname::text AS "table", array_agg(a.attname::text ORDER BY a.attname::text COLLATE "C") AS "columns"
        FROM pg_class t JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
        WHERE t.relnamespace = 'public'::regnamespace AND t.relkind IN ('r', 'p') GROUP BY 1`);
    return new Map(rows.sort((a, b) => a.table < b.table ? -1 : 1).map(row => [row.table, row.columns]));
}

export async function snapshot(db: Sql): Promise<Snapshot> {
    const tables = new Map<string, Table>();
    for (const [table, columns] of await columnsOf(db)) {
        // A sum does not depend on the order of the rows, which can differ
        const [row] = await db.$queryRawUnsafe<{ rows: bigint; sum: string }[]>(`
            SELECT count(*) AS "rows", COALESCE(sum(('x' || left(h, 15))::bit(60)::bigint::numeric + ('x' || right(h, 15))::bit(60)::bigint::numeric * 7), 0)::text AS "sum"
            FROM (SELECT md5(${rowText(columns)}) AS h FROM ${quoted(table)} t) hashes`);
        tables.set(table, { rows: Number(row!.rows), sum: row!.sum });
    }
    const parts = await db.$queryRawUnsafe<{ part: string }[]>(`
        SELECT 'column ' || table_name || '.' || column_name || ' ' || udt_name || ' ' || COALESCE(datetime_precision::text, '') || ' ' || is_nullable || ' ' || COALESCE(column_default, '') AS part
            FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || CASE WHEN convalidated THEN '' ELSE ' not checked' END
            FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype <> 'n'
        UNION ALL SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT 'enum ' || t.typname || ' ' || string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder)
            FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname
        UNION ALL SELECT 'trigger ' || pg_get_triggerdef(g.oid) FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE NOT g.tgisinternal AND c.relnamespace = 'public'::regnamespace
        UNION ALL SELECT 'function ' || p.proname || ' ' || md5(p.prosrc) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
        UNION ALL SELECT 'view ' || viewname || ' ' || md5(definition) FROM pg_views WHERE schemaname = 'public'`);

    const behind = new Map<string, number>(), counters = new Map<string, string>();
    const sequences = await db.$queryRawUnsafe<{ name: string; table: string | null; column: string | null }[]>(`
        SELECT s.relname::text AS "name", t.relname::text AS "table", a.attname::text AS "column"
        FROM pg_class s LEFT JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
            LEFT JOIN pg_class t ON t.oid = d.refobjid LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
        WHERE s.relkind = 'S' AND s.relnamespace = 'public'::regnamespace ORDER BY 1`);
    for (const { name, table, column } of sequences) {
        const [counter] = await db.$queryRawUnsafe<{ next: bigint }[]>(`SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END AS "next" FROM ${quoted(name)}`);
        counters.set(name, String(counter!.next));
        if (!table || !column) continue;
        const [used] = await db.$queryRawUnsafe<{ max: bigint | null }[]>(`SELECT max(${quoted(column)})::bigint AS "max" FROM ${quoted(table)}`);
        if (used?.max != null && used.max >= counter!.next) behind.set(name, Number(used.max - counter!.next) + 1);
    }
    return { tables, parts: new Set(parts.map(p => p.part)), behind, counters };
}

/** The sum of each row under the sum of its key, so that no key leaves the database */
async function rowsOf(db: Sql, table: string): Promise<Map<string, string> | null> {
    const key = await db.$queryRawUnsafe<{ name: string }[]>(`
        SELECT a.attname::text AS "name" FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey::int2[])
        WHERE i.indrelid = '${quoted(table).replaceAll("'", "''")}'::regclass AND i.indisprimary`);
    const columns = (await columnsOf(db)).get(table);
    if (!key.length || !columns) return null;
    const rows = await db.$queryRawUnsafe<{ key: string; sum: string }[]>(`SELECT md5(${rowText(key.map(k => k.name))}) AS "key", md5(${rowText(columns)}) AS "sum" FROM ${quoted(table)} t`);
    return new Map(rows.map(row => [row.key, row.sum]));
}

export async function compareDatabases(a: PrismaClient, b: PrismaClient): Promise<Comparison> {
    return reading(a, txA => reading(b, async txB => {
        const [left, right] = await Promise.all([snapshot(txA), snapshot(txB)]);
        const differences: Difference[] = [];
        let rows = 0;
        for (const [table, one] of left.tables) {
            const other = right.tables.get(table);
            rows += one.rows;
            if (!other || (one.rows === other.rows && one.sum === other.sum)) continue;
            const difference: Difference = { table, a: one.rows, b: other.rows };
            if (Math.max(one.rows, other.rows) <= MAX_ROWS) {
                const [inA, inB] = await Promise.all([rowsOf(txA, table), rowsOf(txB, table)]);
                if (inA && inB) {
                    const common = [...inA].filter(([key]) => inB.has(key));
                    difference.rows = { onlyA: inA.size - common.length, onlyB: inB.size - common.length, changed: common.filter(([key, sum]) => inB.get(key) !== sum).length };
                }
            }
            differences.push(difference);
        }
        const missing = <T>(from: Iterable<T>, there: { has(value: T): boolean }) => [...from].filter(value => !there.has(value));
        const onlyInA = [...missing(left.tables.keys(), right.tables).map(t => `table ${t}`), ...missing(left.parts, right.parts)];
        const onlyInB = [...missing(right.tables.keys(), left.tables).map(t => `table ${t}`), ...missing(right.parts, left.parts)];
        const behindInA = [...left.behind.keys()], behindInB = [...right.behind.keys()];
        const counters = [...left.counters].filter(([name, next]) => right.counters.has(name) && right.counters.get(name) !== next).map(([name]) => name);
        return {
            tables: left.tables.size, rows, differences, onlyInA, onlyInB, behindInA, behindInB, counters,
            same: ![differences, onlyInA, onlyInB, behindInA, behindInB, counters].some(list => list.length)
        };
    }));
}

export function printComparison(result: Comparison) {
    const list = (title: string, lines: string[]) => { if (lines.length) console.log(`\n${title}\n${lines.map(line => `    ${line}`).join('\n')}`); };
    list('These tables are not the same', result.differences.map(({ table, a, b, rows }) =>
        `${table.padEnd(22)} A has ${a} rows, B has ${b}${rows ? `. Only in A: ${rows.onlyA}, only in B: ${rows.onlyB}, different: ${rows.changed}` : ''}`));
    list('Only A has these parts', result.onlyInA);
    list('Only B has these parts', result.onlyInB);
    list('The next number of these counters is not the same', result.counters);
    list('In A these counters would give out a number that is taken', result.behindInA);
    list('In B these counters would give out a number that is taken', result.behindInB);
    console.log(result.same ? `\nTHE SAME: ${result.tables} tables with ${result.rows} rows, and all their parts and counters.` : '\nNOT THE SAME. See above.');
}

await start(import.meta.url, async () => {
    const { values } = options({ a: { type: 'string' }, b: { type: 'string' } });
    const a = readAddress(values.a, '--a'), b = readAddress(values.b, '--b');
    if (sameDatabase(a, b)) throw new Stop('--a and --b are the same database.');
    console.log(`This only reads.\n    A: ${shown(a)}\n    B: ${shown(b)}`);
    const first = await askPassword(a), second = await askPassword(b);
    const result = await withDatabase(first, one => withDatabase(second, two => compareDatabases(one, two)));
    printComparison(result);
    if (!result.same) process.exitCode = 1;
});
