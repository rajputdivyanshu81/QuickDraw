/**
 * Against a real PostgreSQL, because what happens to a change that comes at the same moment is decided there. Skipped without
 *   PARTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/parts    a database that is EMPTIED, on this computer
 *   MOVE_TEST_TOOLS=C:/Program Files/PostgreSQL/17/bin                    the folder with psql
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readAddress } from '#connect';
import { clean, compareChat, copyChat, stateOf, switchTables } from '#partition-chat';
import { SCRIPTS, TOOLS, runMigrations } from '#testing';

const DATABASE = process.env.PARTS_TEST_DATABASE_URL;

it('no migration splits the table: the servers run those by themselves at their start', () => {
    const folder = join(SCRIPTS, '../prisma/migrations');
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter(name => /PARTITION|ChatOther/i.test(readFileSync(join(folder, name), 'utf8')))).toEqual([]);
});

describe.skipIf(!DATABASE || !TOOLS)('Chat in parts', { timeout: 60_000 }, () => {
    /** `db` for the script, which has one connection, and `app` for the people who draw. */
    let db: PrismaClient, app: PrismaClient;
    beforeAll(() => {
        const { host } = readAddress(DATABASE);
        if (host !== '127.0.0.1') throw new Error('This test empties a database, so it runs only on 127.0.0.1');
        db = new PrismaClient({ datasourceUrl: `${DATABASE}?connection_limit=1` });
        app = new PrismaClient({ datasourceUrl: `${DATABASE}?connection_limit=8` });
    });
    afterAll(async () => { await Promise.all([db.$disconnect(), app.$disconnect()]); });

    const ROOMS = 40, SHAPES = 4_000;
    beforeEach(async () => {
        await db.$executeRawUnsafe('DROP SCHEMA public CASCADE');
        await db.$executeRawUnsafe('CREATE SCHEMA public');
        runMigrations(readAddress(DATABASE));
        await app.user.create({ data: { id: 'ann', email: 'ann@x.test', name: 'Ann', password: '' } });
        await app.room.createMany({ data: Array.from({ length: ROOMS }, (_, i) => ({ id: i + 1, slug: `r${i + 1}`, adminId: 'ann' })) });
        await app.$executeRawUnsafe(`INSERT INTO "Chat" ("roomId", "message", "userId", "shapeId") SELECT n % ${ROOMS} + 1, '{"n":' || n || '}', 'ann', 's' || n FROM generate_series(1, ${SHAPES}) n`);
    }, 60_000);

    const all = async () => new Map((await app.chat.findMany({ select: { id: true, message: true } })).map(row => [row.id, row.message]));
    const isSame = async () => (await compareChat(db)).same;

    it('loses nothing and brings nothing back while people draw, on the way there and back', async () => {
        const expected = await all(), errors: unknown[] = [];
        let isOver = false, changes = 0, rooms = ROOMS;
        const oneOf = () => [...expected.keys()][Math.floor(Math.random() * expected.size)]!;
        const person = async (nth: number) => {
            while (!isOver) {
                const kind = Math.random();
                try {
                    if (kind < 0.4) {
                        const { id } = await app.chat.create({ data: { roomId: 1 + nth, userId: 'ann', message: 'new', shapeId: 'x' } });
                        expected.set(id, 'new');
                    } else {
                        // Each person has shapes of their own, so the order of two changes is known
                        const id = oneOf();
                        if (id % 5 !== nth) continue;
                        if (kind < 0.7) {
                            const message = `changed ${++changes}`;
                            await app.chat.update({ where: { id }, data: { message } });
                            expected.set(id, message);
                        } else if (kind < 0.95) {
                            await app.chat.deleteMany({ where: { id } });
                            expected.delete(id);
                        } else {
                            await app.$transaction(async tx => {
                                await tx.chat.update({ where: { id }, data: { message: 'never happened' } });
                                throw new Error('taken back');
                            }).catch(e => { if (!String(e).includes('taken back')) throw e; });
                        }
                    }
                } catch (e) {
                    errors.push(e);
                }
            }
        };
        const people = [0, 1, 2, 3, 4].map(person);
        try {
            await copyChat(db);
            expect(await isSame()).toBe(true);
            await switchTables(db, 'parts');
            expect(await stateOf(db)).toBe('switched');
            await new Promise(resolve => setTimeout(resolve, 1_000));
            expect(await isSame()).toBe(true);
            // A whole board goes, as in deleteRows of http-backend
            await app.$transaction([app.chat.deleteMany({ where: { roomId: rooms } }), app.room.deleteMany({ where: { id: rooms } })]);
            for (const [id] of [...expected].filter(([id]) => id <= SHAPES && id % ROOMS + 1 === rooms)) expected.delete(id);
            await switchTables(db, 'one');
            await new Promise(resolve => setTimeout(resolve, 500));
        } finally {
            isOver = true;
            await Promise.all(people);
        }
        expect(await stateOf(db)).toBe('copying');
        // A shape of the board that was just deleted cannot be changed any more. Nothing else may fail.
        expect(errors.filter(e => (e as { code?: string }).code !== 'P2025')).toEqual([]);
        expect(changes).toBeGreaterThan(20);
        expect(await isSame()).toBe(true);
        expect(await all()).toEqual(expected);
    });

    it('does not bring back a shape that is erased, or lose a change that is made, just while it is copied', async () => {
        await copyChat(db);
        await db.$executeRawUnsafe('DELETE FROM "ChatOther"'); // as if nothing were copied yet
        let copying: Promise<void>;
        await app.$transaction(async tx => {
            await tx.chat.delete({ where: { id: 7 } });
            await tx.chat.update({ where: { id: 8 }, data: { message: 'changed' } });
            copying = copyChat(db);
            await new Promise(resolve => setTimeout(resolve, 300));
        });
        await copying!;
        expect(await isSame()).toBe(true);
        expect(await db.$queryRawUnsafe('SELECT "id", "message" FROM "ChatOther" WHERE "id" IN (7, 8)')).toEqual([{ id: 8, message: 'changed' }]);
    });

    it('has the names, rights and counter that Chat had before, also when the old table is deleted', async () => {
        await db.$executeRawUnsafe('GRANT SELECT, INSERT ON "Chat" TO PUBLIC');
        const parts = () => db.$queryRawUnsafe<{ name: string }[]>(`
            SELECT conname::text AS "name" FROM pg_constraint WHERE conrelid = '"Chat"'::regclass AND contype IN ('p', 'f')
            UNION ALL SELECT indexname FROM pg_indexes WHERE tablename = 'Chat'
            UNION ALL SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"Chat"'::regclass AND contype = 'f'
            UNION ALL SELECT privilege_type || ' for all' FROM information_schema.role_table_grants WHERE table_name = 'Chat' AND grantee = 'PUBLIC'
            UNION ALL SELECT pg_get_serial_sequence('"Chat"', 'id') ORDER BY 1`);
        const before = await parts();
        expect(before.map(p => p.name)).toEqual(expect.arrayContaining(['Chat_pkey', 'Chat_roomId_fkey', 'Chat_roomId_id_idx', 'INSERT for all', 'public."Chat_id_seq"']));
        await copyChat(db);
        await switchTables(db, 'parts');
        await clean(db);
        expect(await stateOf(db)).toBe('parts');
        expect(await parts()).toEqual(before);
        expect((await app.chat.create({ data: { roomId: 1, userId: 'ann', message: 'next' } })).id).toBe(SHAPES + 1);
        await expect(app.chat.create({ data: { roomId: 999, userId: 'ann', message: 'no such room' } })).rejects.toMatchObject({ code: 'P2003' });
    });

    it('refuses to switch when a row is missing or different, and to do a step twice', async () => {
        await expect(switchTables(db, 'parts')).rejects.toThrow('Run --copy first');
        await copyChat(db);
        await expect(switchTables(db, 'one')).rejects.toThrow('no old table');
        await db.$executeRawUnsafe(`UPDATE "ChatOther" SET "message" = 'other' WHERE "id" = 5`);
        await expect(switchTables(db, 'parts')).rejects.toThrow('not the same');
        expect(await stateOf(db)).toBe('copying');
        await clean(db);
        expect(await stateOf(db)).toBe('one');
        await expect(clean(db)).rejects.toThrow('only one table');
        // Nothing is left that would run with every drawing
        expect(await db.$queryRawUnsafe(`SELECT tgname FROM pg_trigger WHERE tgrelid = '"Chat"'::regclass AND NOT tgisinternal`)).toEqual([]);
    });
});
