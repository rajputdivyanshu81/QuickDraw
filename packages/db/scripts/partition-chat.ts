/**
 * Splits the table Chat (one row for each shape) into parts by room while people draw, and can put it back. Nothing
 * runs this by itself, and it is seldom worth it: read docs/runbooks/larger-database.md first.
 *
 *   node packages/db/scripts/partition-chat.ts --database "postgresql://USER@HOST/DATABASE"
 *   with nothing more   only looks: how large the table is, and what comes next
 *   --copy     makes a second table in parts. It gets every change from now on, and a copy of what was there before
 *   --switch   the table in parts becomes Chat, and the old one gets every change from now on
 *   --back     the old table becomes Chat again, with everything that was drawn meanwhile
 *   --clean    deletes the table that is not Chat, whichever that is
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { Stop, askPassword, confirmName, options, readAddress, start, withDatabase } from '#connect';

type Sql = Pick<Prisma.TransactionClient, '$queryRawUnsafe' | '$executeRawUnsafe'>;

const PARTS = 16;
/** So long may one step of copying hold on to its rows. Whoever changes one of them waits. */
const BATCH_MS = 200;
const MAX_TRIES = 60;
const MB = 1024 * 1024;

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Runs the statements that this question answers with. */
async function runAll(tx: Sql, question: string): Promise<void> {
    for (const { sql } of await tx.$queryRawUnsafe<{ sql: string }[]>(question)) await tx.$executeRawUnsafe(sql);
}

/**
 * Everybody who draws queues behind a change that waits for a table. So it gives up after half a second, and tries again.
 * That is also shorter than PostgreSQL waits before it ends one of two that block each other, so it is never the person.
 */
async function quickly(db: PrismaClient, work: (tx: Sql) => Promise<unknown>): Promise<void> {
    for (let attempt = 1; ; attempt++) {
        try {
            await db.$transaction(async tx => {
                await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '500ms'`);
                await work(tx);
            }, { maxWait: 30_000, timeout: 60_000 });
            return;
        } catch (e) {
            if (!String(e).includes('55P03')) throw e;
            if (attempt === MAX_TRIES) throw new Stop('Somebody holds on to the table all the time, perhaps a backup. Nothing of this step was done. Try again later.');
            await pause(1_000);
        }
    }
}

/** `one`: a normal table. `copying`, `switched`: there are two. `parts`: split, and the old one is gone. */
export type State = 'one' | 'copying' | 'switched' | 'parts';
export async function stateOf(db: Sql): Promise<State> {
    const [row] = await db.$queryRawUnsafe<{ chat: string | null; other: string | null }[]>(`
        SELECT (SELECT relkind::text FROM pg_class WHERE oid = to_regclass('public."Chat"')) AS "chat",
            (SELECT relkind::text FROM pg_class WHERE oid = to_regclass('public."ChatOther"')) AS "other"`);
    if (!row?.chat) throw new Stop('This database has no table Chat.');
    if (row.chat === 'r') return row.other ? 'copying' : 'one';
    return row.other ? 'switched' : 'parts';
}

async function makeParts(tx: Sql): Promise<void> {
    const [unique] = await tx.$queryRawUnsafe<{ name: string }[]>(`SELECT indexname::text AS "name" FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'Chat' AND indexname <> 'Chat_pkey' AND indexdef LIKE 'CREATE UNIQUE %'`);
    if (unique) throw new Stop(`${unique.name} allows each value once, and in a table in parts that works only together with the room. This script does not know it.`);

    // With the same counter for new ids
    await tx.$executeRawUnsafe('CREATE TABLE "ChatOther" (LIKE "Chat" INCLUDING DEFAULTS) PARTITION BY HASH ("roomId")');
    for (let i = 0; i < PARTS; i++) {
        await tx.$executeRawUnsafe(`CREATE TABLE "Chat_part_${i}" PARTITION OF "ChatOther" FOR VALUES WITH (MODULUS ${PARTS}, REMAINDER ${i})`);
    }
    // PostgreSQL wants the room in the key. The id is first, because a shape that changes is looked up by it alone.
    await tx.$executeRawUnsafe('ALTER TABLE "ChatOther" ADD CONSTRAINT "ChatOther_pkey" PRIMARY KEY ("id", "roomId")');
    // All the rest as Chat has it now, and not as it was when this was written
    await runAll(tx, `
        SELECT 'ALTER TABLE "ChatOther" ADD CONSTRAINT ' || quote_ident('ChatOther' || substr(conname, 5)) || ' ' || pg_get_constraintdef(oid) AS "sql"
            FROM pg_constraint WHERE conrelid = '"Chat"'::regclass AND contype = 'f'
        UNION ALL SELECT 'CREATE INDEX ' || quote_ident('ChatOther' || substr(indexname, 5)) || ' ON "ChatOther"' || substr(indexdef, position(' USING ' IN indexdef))
            FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'Chat' AND indexname <> 'Chat_pkey'
        UNION ALL SELECT 'GRANT ' || string_agg(privilege_type, ', ') || ' ON "ChatOther" TO ' || CASE grantee WHEN 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(grantee) END
            FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'Chat' AND grantee <> current_user GROUP BY grantee`);
    await tx.$executeRawUnsafe(`
        CREATE FUNCTION public.chat_to_other() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP <> 'INSERT' THEN DELETE FROM public."ChatOther" WHERE "id" = OLD."id" AND "roomId" = OLD."roomId"; END IF;
            IF TG_OP <> 'DELETE' THEN INSERT INTO public."ChatOther" VALUES (NEW.*); END IF;
            RETURN NULL;
        END $$`);
    await followChat(tx);
}

/** From now on every change of Chat is made in ChatOther too, in the same transaction. */
const followChat = (tx: Sql) => tx.$executeRawUnsafe(
    'CREATE TRIGGER chat_to_other AFTER INSERT OR UPDATE OR DELETE ON "Chat" FOR EACH ROW EXECUTE FUNCTION public.chat_to_other()');

/** Can be stopped and started again at any time. */
export async function copyChat(db: PrismaClient, say: (text: string) => void = () => {}): Promise<void> {
    const state = await stateOf(db);
    if (state !== 'one' && state !== 'copying') throw new Stop('Chat is in parts already.');
    if (state === 'one') await quickly(db, makeParts);

    const [row] = await db.$queryRawUnsafe<{ last: number }[]>('SELECT COALESCE(max("id"), 0)::int AS "last" FROM "Chat"');
    const last = row!.last;
    for (let from = 0, step = 500; from < last;) {
        const to = Math.min(from + step, last), began = Date.now();
        // FOR SHARE: without it, a shape that is erased at this moment would come back, and a change would be lost
        await quickly(db, tx => tx.$executeRawUnsafe(
            `INSERT INTO "ChatOther" SELECT * FROM "Chat" WHERE "id" > ${from} AND "id" <= ${to} ORDER BY "id" FOR SHARE ON CONFLICT DO NOTHING`));
        const took = Math.max(Date.now() - began, 1);
        from = to;
        // Drawings with pictures are large, so the number of rows says little
        step = Math.min(Math.max(Math.round(step * BATCH_MS / took), 10), step * 2, 20_000);
        say(`${Math.floor(from / last * 100)}%`);
        await pause(took); // the other half of the time belongs to the people who draw
    }
    // PostgreSQL does this by itself for each part, but never for the whole
    await db.$executeRawUnsafe('ANALYZE "ChatOther"');
}

export interface Compared { rows: number; other: number; same: boolean }
/** Every row with everything in it. One question sees both tables at the same moment, so nobody has to stop drawing. */
export async function compareChat(db: Sql): Promise<Compared> {
    const sums = (table: string) => `(SELECT count(*) AS n, COALESCE(sum(hashtextextended(t::text, 0)::numeric), 0) AS sum FROM "${table}" t)`;
    const [row] = await db.$queryRawUnsafe<{ rows: bigint; other: bigint; same: boolean }[]>(
        `SELECT a.n AS "rows", b.n AS "other", a.n = b.n AND a.sum = b.sum AS "same" FROM ${sums('Chat')} a, ${sums('ChatOther')} b`);
    return { rows: Number(row!.rows), other: Number(row!.other), same: row!.same };
}

/** With its indexes and relations, because later migrations look for them by name. */
async function rename(tx: Sql, from: string, to: string): Promise<void> {
    const renamed = (name: string) => `quote_ident(${name}) || ' RENAME TO ' || quote_ident('${to}' || substr(${name}, ${from.length + 1}))`;
    await runAll(tx, `
        SELECT 'ALTER TABLE "${from}" RENAME CONSTRAINT ' || quote_ident(conname) || ' TO ' || quote_ident('${to}' || substr(conname, ${from.length + 1})) AS "sql"
            FROM pg_constraint WHERE conrelid = '"${from}"'::regclass AND contype = 'f'
        UNION ALL SELECT 'ALTER INDEX ' || ${renamed('c.relname')} FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE i.indrelid = '"${from}"'::regclass`);
    await tx.$executeRawUnsafe(`ALTER TABLE "${from}" RENAME TO "${to}"`);
}

/** The two tables change places. It is the same in both directions, and nobody can draw for some milliseconds. */
export async function switchTables(db: PrismaClient, to: 'parts' | 'one'): Promise<void> {
    const state = await stateOf(db);
    if (state !== (to === 'parts' ? 'copying' : 'switched')) {
        throw new Stop(to === 'parts' ? 'There is nothing to switch to. Run --copy first.' : 'There is no old table to go back to.');
    }
    const { rows, other, same } = await compareChat(db);
    if (!same) throw new Stop(`The two tables are not the same: ${rows} and ${other} rows. Nothing was switched. Run --clean, and begin again.`);
    await quickly(db, async tx => {
        await tx.$executeRawUnsafe('LOCK TABLE "Chat", "ChatOther" IN ACCESS EXCLUSIVE MODE');
        const [counter] = await tx.$queryRawUnsafe<{ name: string }[]>(`SELECT pg_get_serial_sequence('"Chat"', 'id') AS "name"`);
        await tx.$executeRawUnsafe('DROP TRIGGER chat_to_other ON "Chat"');
        await rename(tx, 'Chat', 'ChatBetween');
        await rename(tx, 'ChatOther', 'Chat');
        await rename(tx, 'ChatBetween', 'ChatOther');
        // Otherwise the counter for new ids would be deleted together with the other table
        await tx.$executeRawUnsafe(`ALTER SEQUENCE ${counter!.name} OWNED BY "Chat"."id"`);
        await followChat(tx);
    });
}

export async function clean(db: PrismaClient): Promise<void> {
    const state = await stateOf(db);
    if (state !== 'copying' && state !== 'switched') throw new Stop('There is only one table, so there is nothing to delete.');
    await quickly(db, async tx => {
        await tx.$executeRawUnsafe('DROP TRIGGER chat_to_other ON "Chat"');
        await tx.$executeRawUnsafe('DROP FUNCTION public.chat_to_other()');
        await tx.$executeRawUnsafe('DROP TABLE "ChatOther"');
    });
}

const NEXT: Record<State, string> = {
    one: 'Chat is one normal table.',
    copying: 'Chat is one normal table, and there is a copy in parts. Next: --copy again if it was stopped, then --switch. Or --clean to give up.',
    switched: 'Chat is in parts, and the old table is still there. Next: --back to go back, or --clean when everything has worked for some weeks.',
    parts: 'Chat is in parts, and the old table is gone.'
};

async function look(db: PrismaClient): Promise<void> {
    const [row] = await db.$queryRawUnsafe<{ rows: bigint; bytes: bigint; memory: bigint; hits: number | null }[]>(`
        WITH parts AS (SELECT relid FROM pg_partition_tree('"Chat"') WHERE isleaf UNION SELECT '"Chat"'::regclass)
        SELECT sum(greatest(c.reltuples, 0))::bigint AS "rows", sum(pg_total_relation_size(c.oid))::bigint AS "bytes",
            (SELECT setting::bigint * 8192 FROM pg_settings WHERE name = 'shared_buffers') AS "memory",
            (sum(s.heap_blks_hit + s.idx_blks_hit) / nullif(sum(s.heap_blks_hit + s.idx_blks_hit + s.heap_blks_read + s.idx_blks_read), 0) * 100)::float AS "hits"
        FROM parts JOIN pg_class c ON c.oid = parts.relid LEFT JOIN pg_statio_all_tables s ON s.relid = c.oid WHERE c.relkind = 'r'`);
    const { rows, bytes, memory, hits } = row!;
    console.log(`\n${NEXT[await stateOf(db)]}
    about ${rows} drawings, ${Math.ceil(Number(bytes) / MB)} MB with their indexes. A copy needs the same again on the disk, and for a while up to three times as much for the log.
    ${Math.round(Number(memory) / MB)} MB of memory belong to PostgreSQL itself. ${hits === null ? '' : `${hits.toFixed(1)}% of what was read from this table was in it.`}`);
}

await start(import.meta.url, async () => {
    const flag = { type: 'boolean' } as const;
    const { values } = options({ database: { type: 'string' }, copy: flag, switch: flag, back: flag, clean: flag });
    const address = readAddress(values.database);
    const steps = (['copy', 'switch', 'back', 'clean'] as const).filter(step => values[step]);
    if (steps.length > 1) throw new Stop('One step at a time.');
    const [step] = steps;
    if (step) await confirmName(address, step === 'clean' ? 'The table "ChatOther" will be deleted in' : 'The table of all drawings will be changed in');
    await withDatabase(await askPassword(address), async db => {
        if (step === 'copy') await copyChat(db, text => { process.stdout.write(`\rCopying ... ${text} `); });
        if (step === 'switch' || step === 'back') await switchTables(db, step === 'switch' ? 'parts' : 'one');
        if (step === 'clean') await clean(db);
        else if (step) {
            const { rows, other, same } = await compareChat(db);
            if (!same) throw new Stop(`\nNOT THE SAME: Chat has ${rows} rows, and the other table ${other}. ${step === 'copy' ? 'Run --clean, and begin again.' : 'Do not run --clean. Ask somebody who knows this script.'}`);
            console.log(`\nTHE SAME: both tables have these ${rows} drawings.`);
        }
        await look(db);
    });
});
