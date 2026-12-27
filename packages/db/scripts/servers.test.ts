import { PassThrough } from 'node:stream';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { compareDatabases } from '#compare-databases';
import { ask, readAddress, forTools, withDatabase, withoutRows, Stop } from '#connect';
import { copyDatabase, look, notes, problems, type Look } from '#copy-database';
import { freeze, isFrozen } from '#freeze-database';
import { moveUserIds } from '#move-user-ids';
import { fill, old, people } from '#pretend-data';
import { TOOLS, addressOf, deployMigrations, emptyDatabase, hasServer, migratedDatabase, textOf, type, type Name } from '#testing';

describe('the address of a database', () => {
    it('is refused with a password, through a pooler, or when a part is missing', () => {
        expect(() => readAddress('postgresql://me:secret@db.example.com/app')).toThrow('Take the password out');
        expect(() => readAddress('postgresql://me@ep-a-b-pooler.eu.aws.neon.tech/app')).toThrow('pooler');
        for (const text of [undefined, 'app', 'postgresql://db.example.com/app', 'postgresql://me@db.example.com', 'https://me@db.example.com/app']) expect(() => readAddress(text)).toThrow(Stop);
    });
    it('is encrypted unless the database is on this computer, and the tools get no word that they do not know', () => {
        const { conninfo } = forTools({ ...readAddress('postgresql://me@db.example.com/app?schema=public&pgbouncer=true'), password: 'secret' });
        expect(conninfo).toBe("host='db.example.com' port='5432' user='me' dbname='app' sslmode='require'");
        expect(forTools(readAddress('postgresql://me@127.0.0.1:5/app')).conninfo).not.toContain('sslmode');
    });
    it('never comes out with what is in a row', () => {
        expect(withoutRows('Key (email)=(ann@x.test) already exists. Failing row contains (1, ann).\npostgresql://me:pw@host/x')).toBe('Key (email)=(…) already exists. Failing row …\npostgresql://…@host/x');
    });
});

describe('the question for a password', () => {
    const terminal = () => {
        const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => input }), output = new PassThrough();
        let screen = '';
        output.on('data', chunk => { screen += chunk; });
        return { input, output, screen: () => screen };
    };
    it('shows nothing of it, and other answers as they are typed', async () => {
        const { input, output, screen } = terminal();
        const secret = ask('Password: ', true, { input, output });
        for (const key of 'sk_live_abc\r') input.write(key);
        expect(await secret).toBe('sk_live_abc');
        expect(screen()).toContain('Password: ');
        expect(screen()).not.toMatch(/sk_|abc/);
        const name = ask('Name: ', false, { input, output });
        input.write('move_a\r');
        expect(await name).toBe('move_a');
        expect(screen()).toContain('move_a');
    });
    it('is not asked in a window that would show the answer', async () => {
        await expect(ask('Password: ', true, { input: new PassThrough(), output: new PassThrough() })).rejects.toThrow('would show your password');
    });
});

describe('before a copy', () => {
    const side: Look = { version: 17, megabytes: 100, tables: 0, frozen: true, extensions: [], otherSchemas: [], waitingEmails: 0, awsReminders: 0 };
    const empty = { ...side, frozen: false };
    const target = readAddress('postgresql://me@ep-a.eu.aws.neon.tech/app');
    it('says everything that is in the way', () => {
        expect(problems({ ...side, tables: 9 }, empty, 17, target, false)).toEqual([]);
        expect(problems({ ...side, version: 18, megabytes: 1000, frozen: false }, { ...empty, tables: 3 }, 17, target, false)).toHaveLength(5);
        expect(problems({ ...side, waitingEmails: 2 }, empty, 17, target, false)).toEqual([expect.stringContaining('2 emails are still waiting')]);
        expect(problems({ ...side, frozen: false, waitingEmails: 2 }, empty, 17, target, true)).toEqual([]);
        expect(notes({ ...side, awsReminders: 1 }, empty)).toEqual([expect.stringContaining('EventBridge')]);
        expect(notes(side, { ...empty, version: 18 })[0]).toContain('The way back may then not work');
    });
});

describe.skipIf(!hasServer)('with real databases', () => {
    const open = (name: Name) => {
        const { host, port, user } = addressOf(name);
        return new PrismaClient({ datasourceUrl: `postgresql://${user}@${host}:${port}/${name}?connection_limit=1` });
    };
    const compare = async (one: Name, two: Name) => {
        const a = open(one), b = open(two);
        try {
            return await compareDatabases(a, b);
        } finally {
            await Promise.all([a.$disconnect(), b.$disconnect()]);
        }
    };
    const run = (name: Name, ...sql: string[]) => withDatabase(addressOf(name), async db => { for (const line of sql) await db.$executeRawUnsafe(line); });

    beforeAll(async () => {
        await migratedDatabase('move_a');
        await withDatabase(addressOf('move_a'), fill);
    });
    afterAll(() => withDatabase(addressOf('move_a'), db => freeze(db, false)));

    describe('there and back', () => {
        beforeEach(async () => {
            await emptyDatabase('move_b');
            await emptyDatabase('move_c');
            await withDatabase(addressOf('move_a'), db => freeze(db, false));
        });

        it('copies everything, also what was written on the new side', async () => {
            const [a, b, c] = [addressOf('move_a'), addressOf('move_b'), addressOf('move_c')];
            await withDatabase(a, db => freeze(db, true));
            const there = await copyDatabase(a, b, { tools: TOOLS });
            expect(there).toMatchObject({ same: true, differences: [] });
            expect(there.tables).toBeGreaterThan(20);
            expect(there.rows).toBeGreaterThan(550);

            // Life goes on in the new place. The counters have to carry on after the last number.
            await run('move_b', `INSERT INTO "Room" ("slug", "adminId") VALUES ('made in the new place', '${old('Asha')}')`, `DELETE FROM "Chat" WHERE "shapeId" = 'm1'`);
            expect(await compare('move_a', 'move_b')).toMatchObject({
                same: false, counters: ['Room_id_seq'],
                differences: [{ table: 'Chat', rows: { onlyA: 1, onlyB: 0, changed: 0 } }, { table: 'Room', a: 6, b: 7, rows: { onlyA: 0, onlyB: 1, changed: 0 } }]
            });
            await withDatabase(b, db => freeze(db, true));
            expect((await copyDatabase(b, c, { tools: TOOLS })).same).toBe(true);
            await run('move_c', `INSERT INTO "Room" ("slug", "adminId") VALUES ('back home', '${old('Asha')}')`);
        });

        it('does not start when something could be lost', async () => {
            const [a, b] = [addressOf('move_a'), addressOf('move_b')];
            await expect(copyDatabase(a, b, { tools: TOOLS })).rejects.toThrow('not frozen');
            expect((await copyDatabase(a, b, { tools: TOOLS, practice: true })).same).toBe(true);
            await expect(copyDatabase(a, b, { tools: TOOLS, practice: true })).rejects.toThrow('not empty');
        });

        it('leaves the new database empty when it fails halfway', async () => {
            // The dump has a type of an extension that the new side does not have, so its table cannot be made there
            await run('move_a', 'CREATE EXTENSION IF NOT EXISTS citext', 'CREATE TABLE "Odd" ("word" citext)');
            try {
                await expect(copyDatabase(addressOf('move_a'), addressOf('move_b'), { tools: TOOLS, practice: true })).rejects.toThrow('pg_restore failed');
                expect(await withDatabase(addressOf('move_b'), look)).toMatchObject({ tables: 0 });
            } finally {
                await run('move_a', 'DROP TABLE "Odd"', 'DROP EXTENSION citext');
            }
        });

        it('works from the terminal, and shows nothing about people', async () => {
            const args = ['--from', textOf('move_a'), '--to', textOf('move_b'), '--tools', TOOLS];
            const looked = type('copy-database.ts', [...args, '--look'], ['', '']);
            expect(looked.out).toContain('not frozen');
            expect(type('freeze-database.ts', ['--database', textOf('move_a'), '--on'], ['move_a', '']).out).toContain('Frozen.');
            const copied = type('copy-database.ts', args, ['move_b', '', '']);
            expect(copied.out).toContain('THE SAME: ');
            expect(copied.code).toBe(0);
            await run('move_b', `UPDATE "User" SET "name" = 'Someone else' WHERE "name" = 'Asha'`);
            const compared = type('compare-databases.ts', ['--a', textOf('move_a'), '--b', textOf('move_b')], ['', '']);
            expect(compared.code).toBe(1);
            expect(compared.out).toMatch(/User\s+A has \d+ rows, B has \d+\. Only in A: 0, only in B: 0, different: 1/);
            expect(copied.out + compared.out).not.toMatch(/Asha|Someone|@example|user_/);
        });
    });

    it('has nothing left to do for the migrations after a copy', async () => {
        await emptyDatabase('move_b');
        await emptyDatabase('move_c');
        expect(deployMigrations('move_b')).toContain('successfully applied');
        expect((await copyDatabase(addressOf('move_b'), addressOf('move_c'), { tools: TOOLS, practice: true })).same).toBe(true);
        expect(deployMigrations('move_c')).toContain('No pending migrations');
        // Made by Prisma or by psql, both are the same
        const { onlyInA, onlyInB } = await compare('move_a', 'move_c');
        expect([...onlyInA, ...onlyInB.filter(part => !part.includes('_prisma_migrations'))]).toEqual([]);
    });

    // On RDS one user owns the tables and the servers have another, see infra/terraform/README.md
    it('gives the servers their rights when the owner of the tables makes the copy', async () => {
        await emptyDatabase('move_b');
        const drop = async () => {
            for (const role of ['move_app', 'move_owner']) {
                const [found] = await withDatabase(addressOf('move_b'), db => db.$queryRawUnsafe<object[]>(`SELECT 1 FROM pg_roles WHERE rolname = '${role}'`));
                if (found) await run('move_b', `DROP OWNED BY ${role} CASCADE`, `DROP ROLE ${role}`);
            }
        };
        await drop();
        await run('move_b', 'CREATE ROLE move_owner LOGIN', 'CREATE ROLE move_app LOGIN', 'ALTER SCHEMA public OWNER TO move_owner', 'GRANT USAGE ON SCHEMA public TO move_app',
            'ALTER DEFAULT PRIVILEGES FOR ROLE move_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO move_app',
            'ALTER DEFAULT PRIVILEGES FOR ROLE move_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO move_app');
        const as = (user: string) => ({ ...addressOf('move_b'), user });
        const server = new PrismaClient({ datasourceUrl: textOf('move_b').replace('postgres@', 'move_app@'), log: [] });
        try {
            expect((await copyDatabase(addressOf('move_a'), as('move_owner'), { tools: TOOLS, practice: true })).same).toBe(true);
            await server.$executeRawUnsafe(`INSERT INTO "Room" ("slug", "adminId") VALUES ('from the server', '${old('Asha')}')`);
            await expect(server.$executeRawUnsafe('DROP TABLE "Chat" CASCADE')).rejects.toThrow('must be owner');
            // The owner of the tables is not the owner of the database, and notices the server of the other user
            await expect(withDatabase(as('move_owner'), db => freeze(db, true))).rejects.toThrow('must be owner');
            await expect(withDatabase(as('move_owner'), db => moveUserIds(db, people, { run: true, leaveBehind: 2 }))).rejects.toThrow('1 other programs');
            await server.$disconnect();
            expect((await withDatabase(as('move_owner'), db => moveUserIds(db, people, { run: true, leaveBehind: 2 }))).renamed).toBe(43);
        } finally {
            await server.$disconnect();
            await drop();
        }
    });

    it('sees a changed row, a lost row, a part that is gone, and a counter that is behind', async () => {
        await emptyDatabase('move_b');
        await copyDatabase(addressOf('move_a'), addressOf('move_b'), { tools: TOOLS, practice: true });
        await run('move_b', `UPDATE "Room" SET "document" = NULL WHERE "document" = ''`, `DELETE FROM "DsaDay" WHERE "day" = '2027-01-03'`, `DROP INDEX "Chat_userId_idx"`, `SELECT setval('"Chat_id_seq"', 1)`);
        const result = await compare('move_a', 'move_b');
        expect(result.same).toBe(false);
        expect(result.differences.map(d => [d.table, d.rows])).toEqual([['DsaDay', { onlyA: 1, onlyB: 0, changed: 0 }], ['Room', { onlyA: 0, onlyB: 0, changed: 4 }]]);
        expect(result.onlyInA).toEqual([expect.stringContaining('Chat_userId_idx')]);
        expect(result.onlyInB).toEqual([]);
        expect(result.behindInB).toEqual(['Chat_id_seq']);
        expect(result.counters).toEqual(['Chat_id_seq']);
    });

    it('stops a server that was forgotten from writing, until it is allowed again', async () => {
        const server = new PrismaClient({ datasourceUrl: textOf('move_a'), log: [] });
        await withDatabase(addressOf('move_a'), db => freeze(db, false));
        const write = () => server.$executeRawUnsafe(`UPDATE "Room" SET "title" = "title" WHERE "id" = 1`);
        try {
            await write();
            await withDatabase(addressOf('move_a'), db => freeze(db, true));
            // The first question can meet the connection that was ended
            await write().catch(() => {});
            await expect(write()).rejects.toThrow('read-only transaction');
            expect(await server.$queryRawUnsafe('SELECT 1 AS "one"')).toHaveLength(1);
            expect(await withDatabase(addressOf('move_a'), isFrozen)).toBe(true);
            await withDatabase(addressOf('move_a'), db => freeze(db, false));
            await server.$disconnect();
            await write();
        } finally {
            await server.$disconnect();
        }
    });
});
