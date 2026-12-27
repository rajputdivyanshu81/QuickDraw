/**
 * Clerk gives everybody a new id when we go from its development instance to production. This changes the ids in
 * our database once, and with --back it changes them back. See docs/runbooks/clerk-production.md.
 *
 *   node packages/db/scripts/move-user-ids.ts --database "postgresql://USER@HOST/DATABASE" --people people.json
 *   the same with --run     changes them, all or nothing. Without it the script only counts.
 *   the same with --back    from production to development
 */
import { readFileSync } from 'node:fs';
import type { Prisma, PrismaClient } from '@prisma/client';
import { Stop, askPassword, confirmName, options, readAddress, start, withDatabase } from '#connect';
import { OTHERS } from '#freeze-database';
import { PLACES, type Holds } from '#user-id-places';

type Sql = Pick<Prisma.TransactionClient, '$queryRawUnsafe' | '$executeRawUnsafe'>;

/** What clerk-id-map.ts writes. Only ids. */
export interface People {
    people: { old: string; new: string }[];
    /** In development, and not found in production */
    onlyOld: string[];
    /** Signed up in production, and never had an account in development */
    onlyNew: string[];
}

export interface Options {
    run?: boolean;
    back?: boolean;
    /** How many people may stay without a login. It has to be the exact number, so that nobody overlooks them. */
    leaveBehind?: number;
    evenIfConnected?: boolean;
}

export interface Report {
    ran: boolean;
    /** Accounts that get their new id */
    renamed: number;
    /** Of these, how many had a second account under the new id, which was joined with the first */
    joined: number;
    /** Two accounts of one person that stay apart, because one of them was deleted */
    apart: string[];
    /** Accounts in the database that nobody can sign in to afterwards */
    stranded: string[];
    /** In the file, and never opened QuickDraw, or moved before */
    notHere: number;
    /** Rows that belong to these people, by column */
    rows: Record<string, number>;
    /** Rows of joined accounts that say the same thing twice, by table */
    twice: Record<string, number>;
    /** Text that people typed and that has such an id in it. It stays as it is. */
    inWords: Record<string, number>;
    /** Rows that nobody can change, because they are encrypted */
    sealed: number;
    warnings: string[];
}

const ID = /^user_[A-Za-z0-9]{10,}$/;
const DELETED = 'deleted-account'; // DELETED_ACCOUNT in user-sync.ts
/** To look through text without knowing whose id is in it */
const ANY_ID = 'user_[A-Za-z0-9]+';

export function readPeople(text: string): People {
    let file: Partial<People>;
    try {
        file = JSON.parse(text) as Partial<People>;
    } catch {
        throw new Stop('The file with the people is not JSON.');
    }
    const { people, onlyOld = [], onlyNew = [] } = file ?? {};
    if (!Array.isArray(people) || !Array.isArray(onlyOld) || !Array.isArray(onlyNew)) throw new Stop('The file with the people needs a list "people". clerk-id-map.ts makes it.');
    const all = [...people.flatMap(p => [p?.old, p?.new]), ...onlyOld, ...onlyNew];
    const wrong = all.find(id => typeof id !== 'string' || !ID.test(id));
    if (wrong !== undefined) throw new Stop(`This is not a user id of Clerk: ${JSON.stringify(wrong)}`);
    // Two people with one new id would get each other's boards. An id on both sides would move twice.
    const seen = new Set<string>();
    for (const id of all as string[]) {
        if (seen.has(id)) throw new Stop(`${id} is in the file more than once.`);
        seen.add(id);
    }
    return { people, onlyOld, onlyNew };
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** One place in the database, as it really is there and not as schema.prisma says */
interface Place { table: string; column: string }
const nameOf = ({ table, column }: Place) => `${table}.${column}`;

async function relationsToUser(db: Sql): Promise<Place[]> {
    const rows = await db.$queryRawUnsafe<(Place & { name: string; follows: boolean; columns: number })[]>(`
        SELECT t.relname::text AS "table", a.attname::text AS "column", c.conname::text AS "name",
            c.confupdtype = 'c' AS "follows", cardinality(c.conkey) AS "columns"
        FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND c.confrelid = '"User"'::regclass ORDER BY 1, 2`);
    // With ON UPDATE CASCADE the database itself changes every row of a person when the id changes
    const odd = rows.find(row => !row.follows || row.columns !== 1);
    if (odd) throw new Stop(`The relation ${odd.name} does not follow when the id of a person changes (it needs ON UPDATE CASCADE). Nothing was changed.`);
    return rows.map(({ table, column }) => ({ table, column }));
}

async function textColumns(db: Sql, relations: Place[]): Promise<(Place & { type: string })[]> {
    const rows = await db.$queryRawUnsafe<(Place & { type: string })[]>(`
        SELECT c.table_name::text AS "table", c.column_name::text AS "column", c.udt_name::text AS "type"
        FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
        WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.table_name <> '_prisma_migrations'
            AND c.udt_name IN ('text', 'varchar', 'bpchar', 'json', 'jsonb', '_text', '_varchar', '_json', '_jsonb', 'bytea') ORDER BY 1, 2`);
    const known = new Set(['User.id', ...relations.map(nameOf)]);
    return rows.filter(row => !known.has(nameOf(row)));
}

const count = async (db: Sql, sql: string, ...values: unknown[]) => Number((await db.$queryRawUnsafe<{ n: bigint }[]>(sql, ...values))[0]!.n);

/** The pairs as a table inside a question. A temporary table is not possible while we only read. */
const PAIRS = `pairs AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS p("old" text, "new" text))`;

/** How many rows of this column have one of the old ids somewhere in their text */
function countInside(db: Sql, { table, column, type }: Place & { type: string }, pairs: string) {
    const at = quoted(column);
    const text = type === 'bytea' ? `encode(${at}, 'escape')` : `${at}::text`;
    // Quick first look, because drawings can be large
    const maybe = type === 'bytea' ? `position('user_'::bytea IN ${at}) > 0` : `strpos(${text}, 'user_') > 0`;
    return count(db, `WITH ${PAIRS} SELECT count(*) AS n FROM ${quoted(table)}
        WHERE ${maybe} AND EXISTS (SELECT 1 FROM regexp_matches(${text}, '${ANY_ID}', 'g') AS hit JOIN pairs ON pairs."old" = hit[1])`, pairs);
}

/**
 * What to do when both accounts of one person have a row where only one is allowed. `o` is the row that stays, `n` the
 * one that goes. The last statement of `sql` deletes `n`.
 */
interface Join { table: string; column: string; same: string[]; keep?: string }
const JOINS: Join[] = [
    { table: 'TeamMember', column: 'userId', same: ['teamId'], keep: `"role" = CASE WHEN 'ADMIN' IN (o."role"::text, n."role"::text) THEN 'ADMIN'::"TeamRole" ELSE o."role" END, "createdAt" = LEAST(o."createdAt", n."createdAt")` },
    // A candidate stays a candidate, because an interviewer sees the notes and the scores
    { table: 'RoomMember', column: 'userId', same: ['roomId'], keep: `"role" = (SELECT r FROM unnest(ARRAY[o."role", n."role"]) AS r ORDER BY array_position(ARRAY['OWNER', 'CANDIDATE', 'INTERVIEWER', 'EDITOR', 'VIEWER'], r::text) LIMIT 1), "createdAt" = LEAST(o."createdAt", n."createdAt")` },
    { table: 'EmailUse', column: 'userId', same: ['day'], keep: `"count" = o."count" + n."count"` },
    // Both texts, the older one first
    { table: 'InterviewNote', column: 'authorId', same: ['interviewId'], keep: `"body" = CASE WHEN o."updatedAt" <= n."updatedAt" THEN concat_ws(E'\\n\\n', NULLIF(o."body", ''), NULLIF(n."body", '')) ELSE concat_ws(E'\\n\\n', NULLIF(n."body", ''), NULLIF(o."body", '')) END, "updatedAt" = GREATEST(o."updatedAt", n."updatedAt")` },
    {
        table: 'DsaProgress', column: 'userId', same: ['problemId'],
        keep: `"solvedAt" = LEAST(o."solvedAt", n."solvedAt"), "triedAt" = GREATEST(o."triedAt", n."triedAt"),
            "language" = CASE WHEN n."triedAt" > COALESCE(o."triedAt", '-infinity') THEN COALESCE(n."language", o."language") ELSE COALESCE(o."language", n."language") END,
            "roomId" = COALESCE((SELECT d."roomId" FROM "CodeDocument" d WHERE d."roomId" IN (o."roomId", n."roomId") ORDER BY d."updatedAt" DESC LIMIT 1), o."roomId", n."roomId")`
    },
    // The browser makes this id, so the same id is the same answer
    { table: 'DsaSubmission', column: 'userId', same: ['id'] },
    { table: 'DsaDay', column: 'userId', same: ['day'] }
];

/** The rows of both accounts, for `pairs` or `joining` with the columns old and new */
const bothRows = ({ table, column, same }: Join, pairs: string) =>
    `${quoted(table)} n, ${quoted(table)} o, ${pairs} WHERE n.${quoted(column)} = ${pairs}."new" AND o.${quoted(column)} = ${pairs}."old" AND ${same.map(c => `o.${quoted(c)} = n.${quoted(c)}`).join(' AND ')}`;

/** Stops when a table allows one row for each person and nobody has said here what to do with two. */
async function checkUnique(db: Sql, relations: Place[]) {
    const rows = await db.$queryRawUnsafe<{ table: string; name: string; columns: string[] }[]>(`
        SELECT t.relname::text AS "table", i.relname::text AS "name", array_agg(COALESCE(a.attname::text, '?') ORDER BY k.n) AS "columns"
        FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
            JOIN pg_namespace s ON s.oid = t.relnamespace AND s.nspname = 'public'
            CROSS JOIN LATERAL unnest(x.indkey::int2[]) WITH ORDINALITY AS k(attnum, n)
            LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum AND k.attnum > 0
        WHERE x.indisunique GROUP BY 1, 2`);
    const people = new Set([...relations.map(nameOf), ...Object.entries(PLACES).filter(([, holds]) => holds === 'plain').map(([place]) => place)]);
    for (const { table, name, columns } of rows) {
        const own = columns.filter(column => people.has(`${table}.${column}`));
        if (!own.length) continue;
        const rule = JOINS.find(j => j.table === table && own.length === 1 && j.column === own[0] && [...j.same, j.column].sort().join() === [...columns].sort().join());
        if (!rule) throw new Stop(`${name} allows one row for each person, and JOINS in move-user-ids.ts does not say what happens when both accounts of a person have one. Nothing was changed.`);
    }
}

interface Row { id: string; deleted: boolean }

async function look(db: Sql, { people, onlyOld, onlyNew }: People, back: boolean) {
    const pairs = back ? people.map(p => ({ old: p.new, new: p.old })) : people;
    /** Who can sign in afterwards */
    const logins = new Set([...pairs.map(p => p.new), ...(back ? onlyOld : onlyNew)]);
    const accounts = new Map((await db.$queryRawUnsafe<Row[]>(`SELECT "id", "password" = '${DELETED}' AS "deleted" FROM "User"`)).map(row => [row.id, row]));

    const move: typeof pairs = [], join: typeof pairs = [], apart: string[] = [];
    let notHere = 0;
    for (const pair of pairs) {
        const from = accounts.get(pair.old), to = accounts.get(pair.new);
        if (!from) notHere++;
        else if (!to) move.push(pair);
        // Joining would bring a deleted account back, or delete one that is in use
        else if (from.deleted || to.deleted) apart.push(pair.old);
        else {
            move.push(pair);
            join.push(pair);
        }
    }
    const moving = new Set(move.map(p => p.old));
    const stranded = [...accounts.values()].filter(({ id, deleted }) => !deleted && ID.test(id) && !moving.has(id) && !logins.has(id)).map(({ id }) => id);
    return { move, join, apart, stranded, notHere };
}

/** Rows of these people by column, whichever of their two ids is in it */
async function rowsOf(db: Sql, places: Place[], pairs: string) {
    const rows: Record<string, number> = {};
    for (const place of places) {
        rows[nameOf(place)] = await count(db, `WITH ${PAIRS} SELECT count(*) AS n FROM ${quoted(place.table)} WHERE ${quoted(place.column)} IN (SELECT "old" FROM pairs UNION ALL SELECT "new" FROM pairs)`, pairs);
    }
    return rows;
}

async function plan(db: Sql, file: People, { back = false }: Options) {
    const relations = await relationsToUser(db);
    await checkUnique(db, relations);
    const texts = await textColumns(db, relations);
    const { move, join, ...rest } = await look(db, file, back);
    const pairs = JSON.stringify(move), joinPairs = JSON.stringify(join);

    const report: Report = { ran: false, renamed: move.length, joined: join.length, ...rest, rows: {}, twice: {}, inWords: {}, sealed: 0, warnings: [] };
    const plain: Place[] = [], inside: typeof texts = [];
    for (const place of texts) {
        const name = nameOf(place);
        const holds: Holds | undefined = PLACES[name];
        const isTyped = (holds ?? 'other') === 'words';
        if (holds === 'sealed') {
            const waiting = await count(db, `SELECT count(*) AS n FROM ${quoted(place.table)}`);
            if (waiting) report.warnings.push(`${place.table} has ${waiting} rows with encrypted user ids. --run waits until they are gone.`);
            report.sealed += waiting;
        } else if (holds === 'plain') plain.push(place);
        else if (holds === 'inside') inside.push(place);
        else {
            const found = move.length ? await countInside(db, place, pairs) : 0;
            if (found && !isTyped) throw new Stop(`${name} has ids of people in ${found} rows, and user-id-places.ts does not know that. Nothing was changed.`);
            if (found) report.inWords[name] = found;
            if (!holds) report.warnings.push(`${name} is in this database and not in schema.prisma. It has no id of these people.`);
        }
    }
    report.rows = await rowsOf(db, [...relations, ...plain], pairs);
    for (const rule of join.length ? JOINS : []) {
        const n = await count(db, `WITH ${PAIRS} SELECT count(*) AS n FROM ${bothRows(rule, 'pairs')}`, joinPairs);
        if (n) report.twice[rule.table] = n;
    }
    if (join.length) {
        const scores = await count(db, `WITH ${PAIRS} SELECT count(*) AS n FROM "InterviewReview" n, "InterviewReview" o, pairs WHERE n."authorId" = pairs."new" AND o."authorId" = pairs."old" AND o."interviewId" = n."interviewId" AND o."author" = 'HUMAN' AND n."author" = 'HUMAN'`, joinPairs);
        if (scores) report.warnings.push(`${scores} interviews have two scorecards of the same person afterwards. Both stay.`);
        const roles = await count(db, `WITH ${PAIRS} SELECT count(*) AS n FROM ${bothRows(JOINS.find(j => j.table === 'RoomMember')!, 'pairs')} AND 'CANDIDATE' IN (o."role"::text, n."role"::text) AND 'INTERVIEWER' IN (o."role"::text, n."role"::text)`, joinPairs);
        if (roles) report.warnings.push(`In ${roles} interviews one person is the candidate with one account and an interviewer with the other. They stay the candidate.`);
    }
    return { report, relations, plain, inside, pairs, joinPairs };
}

/** Puts everything of the second account into the first one, and deletes the second one, which is then empty. */
async function joinAccounts(db: Sql, relations: Place[], places: Place[], joinPairs: string): Promise<Map<string, number>> {
    const gone = new Map<string, number>();
    const remove = async (table: string, sql: string) => gone.set(table, (gone.get(table) ?? 0) + await db.$executeRawUnsafe(sql));
    await db.$executeRawUnsafe(`CREATE TEMP TABLE joining ON COMMIT DROP AS WITH ${PAIRS} SELECT * FROM pairs`, joinPairs);
    for (const rule of JOINS) {
        const { table, column, same, keep } = rule;
        const both = `n.${quoted(column)} = joining."new" AND o.${quoted(column)} = joining."old" AND ${same.map(c => `o.${quoted(c)} = n.${quoted(c)}`).join(' AND ')}`;
        if (keep) await db.$executeRawUnsafe(`UPDATE ${quoted(table)} o SET ${keep} FROM ${quoted(table)} n, joining WHERE ${both}`);
        await remove(table, `DELETE FROM ${quoted(table)} n USING ${quoted(table)} o, joining WHERE ${both}`);
    }
    for (const { table, column } of places) {
        await db.$executeRawUnsafe(`UPDATE ${quoted(table)} t SET ${quoted(column)} = joining."old" FROM joining WHERE t.${quoted(column)} = joining."new"`);
    }
    // The owner of a board who opened it with the second account is not a guest of their own board
    await remove('RoomMember', `DELETE FROM "RoomMember" m USING joining, "Room" r WHERE m."userId" = joining."old" AND r."id" = m."roomId" AND r."adminId" = m."userId" AND m."role" <> 'OWNER'`);

    // Deleting an account deletes its rows too, so there must be none
    for (const { table, column } of relations) {
        const left = await count(db, `SELECT count(*) AS n FROM ${quoted(table)} t JOIN joining ON t.${quoted(column)} = joining."new"`);
        if (left) throw new Stop(`${left} rows of ${table} would be lost. Nothing was changed.`);
    }
    // The newer account knows the name and the address better, unless it has only what we made up. Two accounts cannot
    // have the same address, so the second one goes first.
    await db.$executeRawUnsafe(`CREATE TEMP TABLE second_account ON COMMIT DROP AS SELECT joining."old", u."email", u."name", u."photo", u."isLifetimeSubscriber" FROM "User" u JOIN joining ON joining."new" = u."id"`);
    await remove('User', `DELETE FROM "User" u USING joining WHERE u."id" = joining."new"`);
    await db.$executeRawUnsafe(`UPDATE "User" u SET
        "email" = CASE WHEN s."email" ~ '^${ANY_ID}@clerk\\.com$' THEN u."email" ELSE s."email" END,
        "name" = CASE WHEN s."name" IN ('User', '') THEN u."name" ELSE s."name" END,
        "photo" = COALESCE(s."photo", u."photo"),
        "isLifetimeSubscriber" = u."isLifetimeSubscriber" OR s."isLifetimeSubscriber"
        FROM second_account s WHERE u."id" = s."old"`);
    return gone;
}

/** Our code wrote these ids into a text, so they change there too. */
async function changeInside(db: Sql, inside: (Place & { type: string })[]) {
    await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION pg_temp.with_new_ids(text) RETURNS text LANGUAGE plpgsql AS $$
        DECLARE pair record; result text := $1;
        BEGIN
            FOR pair IN SELECT DISTINCT moving."old", moving."new" FROM regexp_matches($1, '${ANY_ID}', 'g') AS hit JOIN moving ON moving."old" = hit[1] LOOP
                result := regexp_replace(result, pair."old" || '(?![A-Za-z0-9])', pair."new", 'g');
            END LOOP;
            RETURN result;
        END $$`);
    for (const { table, column, type } of inside) {
        const at = quoted(column);
        if (type === 'bytea') throw new Stop(`${table}.${column} holds bytes, and this script cannot change ids in them. Nothing was changed.`);
        const base = type.replace(/^_/, '');
        const value = type.startsWith('_')
            ? `ARRAY(SELECT pg_temp.with_new_ids(x::text)::${base} FROM unnest(${at}) WITH ORDINALITY AS list(x, n) ORDER BY n)`
            : `pg_temp.with_new_ids(${at}::text)::${base}`;
        await db.$executeRawUnsafe(`UPDATE ${quoted(table)} SET ${at} = ${value} WHERE strpos(${at}::text, 'user_') > 0`);
    }
}

async function sizes(db: Sql): Promise<Map<string, number>> {
    const tables = await db.$queryRawUnsafe<{ name: string }[]>(`SELECT tablename::text AS "name" FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`);
    const result = new Map<string, number>();
    for (const { name } of tables) result.set(name, await count(db, `SELECT count(*) AS n FROM ${quoted(name)}`));
    return result;
}

async function change(db: Sql, file: People, settings: Options): Promise<Report> {
    await db.$executeRawUnsafe(`SET LOCAL lock_timeout = '20s'`);
    const connected = await count(db, `SELECT count(*) AS n ${OTHERS}`);
    if (connected && !settings.evenIfConnected) {
        throw new Stop(`${connected} other programs are connected to this database. Stop both servers first: they could write old ids again. When you know that these are not the servers, add --even-if-connected.`);
    }
    // Others can read meanwhile, and whoever writes waits
    const tables = [...(await sizes(db)).keys()].map(quoted).join(', ');
    await db.$executeRawUnsafe(`LOCK TABLE ${tables} IN SHARE ROW EXCLUSIVE MODE`);
    const before = await sizes(db);
    const { report, relations, plain, inside, pairs, joinPairs } = await plan(db, file, settings);
    if (report.stranded.length !== (settings.leaveBehind ?? 0)) {
        throw new Stop(`${report.stranded.length} accounts in the database would have no login afterwards. Nothing was changed.\nLook at them first (step "People who are missing" in the guide). To go on without them, add --leave-behind ${report.stranded.length}`);
    }
    if (report.sealed) throw new Stop(`${report.sealed} emails are still waiting to be sent, and hold user ids that nobody can change. Start the worker, wait until EmailTask is empty, stop everything and try again. Nothing was changed.`);
    if (!report.renamed) return { ...report, ran: true };

    const places = [...relations, ...plain];
    const gone = report.joined ? await joinAccounts(db, relations, places, joinPairs) : new Map<string, number>();
    await db.$executeRawUnsafe(`CREATE TEMP TABLE moving ON COMMIT DROP AS WITH ${PAIRS} SELECT * FROM pairs`, pairs);
    // The rows of these people follow by themselves
    const renamed = await db.$executeRawUnsafe(`UPDATE "User" u SET "id" = moving."new" FROM moving WHERE u."id" = moving."old"`);
    for (const { table, column } of plain) await db.$executeRawUnsafe(`UPDATE ${quoted(table)} t SET ${quoted(column)} = moving."new" FROM moving WHERE t.${quoted(column)} = moving."old"`);
    await changeInside(db, inside);

    // Everything is counted again before it becomes final
    const wrong: string[] = [];
    if (renamed !== report.renamed) wrong.push(`${renamed} accounts instead of ${report.renamed}`);
    const after = await sizes(db);
    for (const [table, size] of before) {
        if (after.get(table) !== size - (gone.get(table) ?? 0)) wrong.push(`${table} has ${after.get(table)} rows`);
    }
    for (const { table, column } of [{ table: 'User', column: 'id' }, ...places]) {
        const left = await count(db, `SELECT count(*) AS n FROM ${quoted(table)} t JOIN moving ON t.${quoted(column)} = moving."old"`);
        if (left) wrong.push(`${left} old ids in ${table}.${column}`);
    }
    for (const place of inside) {
        const left = await countInside(db, place, pairs);
        if (left) wrong.push(`${left} old ids in ${nameOf(place)}`);
    }
    const now = await rowsOf(db, places, pairs);
    for (const [place, rows] of Object.entries(report.rows)) {
        const table = place.split('.')[0]!;
        // Only tables with a rule lose rows, and each of these has one column for a person
        if (now[place] !== rows - (gone.get(table) ?? 0)) wrong.push(`${place} has ${now[place]} rows instead of ${rows}`);
    }
    if (wrong.length) throw new Stop(`Something does not add up, so nothing was changed: ${wrong.join(', ')}`);
    return { ...report, ran: true };
}

export async function moveUserIds(db: PrismaClient, file: People, settings: Options = {}): Promise<Report> {
    return db.$transaction(async tx => {
        if (settings.run) return change(tx, file, settings);
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        return (await plan(tx, file, settings)).report;
    }, { maxWait: 30_000, timeout: 30 * 60_000 });
}

function print(report: Report, { leaveBehind }: Options) {
    const list = (title: string, rows: Record<string, number>) => {
        const shownRows = Object.entries(rows).filter(([, n]) => n);
        if (shownRows.length) console.log(`\n${title}\n${shownRows.map(([name, n]) => `    ${name.padEnd(30)} ${n}`).join('\n')}`);
    };
    console.log(`\nPeople in the file who get their other id:      ${report.renamed}`);
    console.log(`    of them with two accounts, joined into one: ${report.joined}`);
    console.log(`In the file but not in this database:           ${report.notHere}   (never opened QuickDraw, or already moved)`);
    list('Rows that go with them', report.rows);
    list('Rows that both accounts of a person have, so that one of the two goes', report.twice);
    list('Text that somebody typed with such an id in it. It stays as it is', report.inWords);
    for (const warning of report.warnings) console.log(`\nNote: ${warning}`);
    if (report.apart.length) console.log(`\nOne of their two accounts was deleted, so these stay as they are:\n    ${report.apart.join('\n    ')}`);
    if (report.stranded.length) console.log(`\nNobody can sign in to these accounts afterwards${leaveBehind ? ', as you allowed' : ''}:\n    ${report.stranded.join('\n    ')}`);
}

await start(import.meta.url, async () => {
    const { values } = options({
        database: { type: 'string' }, people: { type: 'string' }, run: { type: 'boolean' }, back: { type: 'boolean' },
        'leave-behind': { type: 'string' }, 'even-if-connected': { type: 'boolean' }
    });
    const address = readAddress(values.database);
    if (!values.people) throw new Stop('Say which file has the people: --people people.json');
    const behind = values['leave-behind'];
    if (behind !== undefined && !/^\d+$/.test(behind)) throw new Stop('--leave-behind needs a number');
    let text: string;
    try {
        text = readFileSync(values.people, 'utf8');
    } catch {
        throw new Stop(`There is no file ${values.people}`);
    }
    const file = readPeople(text);
    const settings: Options = { run: values.run, back: values.back, leaveBehind: behind === undefined ? undefined : Number(behind), evenIfConnected: values['even-if-connected'] };
    const direction = values.back ? 'from production back to development' : 'from development to production';
    await confirmName(address, values.run ? `This CHANGES the user ids ${direction} in` : `This only counts, and changes nothing. User ids ${direction} in`);
    const report = await withDatabase(await askPassword(address), db => moveUserIds(db, file, settings));
    print(report, settings);
    if (!values.run) console.log('\nThis was only a count. Nothing was changed. Add --run to do it.');
    else console.log(report.renamed ? '\nDone. All ids are changed.' : '\nThere was nothing left to change.');
});
