import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { moveUserIds, readPeople, type People } from '#move-user-ids';
import { WAITING_EMAIL, clear, fill, now, old, people } from '#pretend-data';
import { addressOf, hasServer, migratedDatabase, textOf, type } from '#testing';

describe('the file with the people', () => {
    const text = (file: object) => JSON.stringify(file);
    it('has to be clear about everybody', () => {
        expect(readPeople(text(people)).people).toHaveLength(people.people.length);
        expect(() => readPeople('{')).toThrow('not JSON');
        expect(() => readPeople('{}')).toThrow('needs a list');
        expect(() => readPeople(text({ people: [{ old: 'user_1', new: now('A') }] }))).toThrow('not a user id');
        expect(() => readPeople(text({ people: [{ old: old('A'), new: now('A') }, { old: old('B'), new: now('A') }] }))).toThrow('more than once');
        expect(() => readPeople(text({ people: [{ old: old('A'), new: now('A') }, { old: now('A'), new: now('B') }] }))).toThrow('more than once');
    });
});

describe.skipIf(!hasServer)('with a real database', () => {
    let db: PrismaClient;
    const rows = <T = Record<string, unknown>>(sql: string) => db.$queryRawUnsafe<T[]>(sql);
    const one = async <T = Record<string, unknown>>(sql: string) => (await rows<T>(sql))[0]!;
    /** Every row of every table, to see that nothing at all changed */
    async function everything() {
        const tables = await rows<{ name: string }>(`SELECT tablename::text AS "name" FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`);
        const result: Record<string, unknown> = {};
        for (const { name } of tables) result[name] = (await one(`SELECT count(*)::int AS "n", md5(string_agg(t::text, '|' ORDER BY t::text COLLATE "C")) AS "sum" FROM "${name}" t`));
        return result as Record<string, { n: number; sum: string }>;
    }
    /** Cleo, and the first account of Finn */
    const RUN = { run: true, leaveBehind: 2, evenIfConnected: false };

    beforeAll(async () => {
        await migratedDatabase('move_a');
        const { host, port, user, name } = addressOf('move_a');
        db = new PrismaClient({ datasourceUrl: `postgresql://${user}@${host}:${port}/${name}?connection_limit=1` });
    });
    afterAll(() => db?.$disconnect());
    beforeEach(async () => {
        await clear(db);
        await fill(db);
    });

    it('has pretend data in every table, so that these tests mean something', async () => {
        const empty = Object.entries(await everything()).filter(([name, { n }]) => !n && !['_prisma_migrations', 'EmailTask'].includes(name)).map(([name]) => name);
        expect(empty, 'Add rows for a new table to pretend-data.ts').toEqual([]);
    });

    it('only counts at first', async () => {
        const before = await everything();
        const report = await moveUserIds(db, people);
        expect(await everything()).toEqual(before);
        expect(report).toMatchObject({
            ran: false, renamed: 43, joined: 1, apart: [old('Finn')], stranded: [old('Cleo'), old('Finn')], notHere: 1,
            twice: { TeamMember: 1, RoomMember: 2, EmailUse: 1, InterviewNote: 1, DsaProgress: 1, DsaSubmission: 1, DsaDay: 1 },
            inWords: { 'Chat.message': 1, 'Interview.setup': 1 }
        });
        expect(report.rows['Room.adminId']).toBe(6);
        expect(report.warnings).toHaveLength(2);
    });

    it('changes everything or nothing', async () => {
        const before = await everything();
        await expect(moveUserIds(db, people, { run: true })).rejects.toThrow('--leave-behind 2');
        await expect(moveUserIds(db, people, { run: true, leaveBehind: 3 })).rejects.toThrow('2 accounts');
        // Something that fails at the very end
        await db.$executeRawUnsafe(`ALTER TABLE "User" ADD CONSTRAINT short CHECK ("id" <> '${now('Many39')}')`);
        await expect(moveUserIds(db, people, RUN)).rejects.toThrow();
        await db.$executeRawUnsafe('ALTER TABLE "User" DROP CONSTRAINT short');
        expect(await everything()).toEqual(before);
    });

    it('gives everybody their new id, in every place', async () => {
        const report = await moveUserIds(db, people, RUN);
        expect(report.ran).toBe(true);
        expect(await one(`SELECT "email", "name" FROM "User" WHERE "id" = '${now('Asha')}'`)).toEqual({ email: `${now('Asha')}@clerk.com`, name: 'Asha' });
        expect(await rows(`SELECT 1 FROM "User" WHERE "id" IN ('${old('Asha')}', '${old('Ben')}')`)).toEqual([]);
        expect(await rows(`SELECT "id" FROM "Room" WHERE "adminId" = '${now('Asha')}' ORDER BY 1`)).toEqual([{ id: 1 }, { id: 3 }]);
        // Everybody else stays as they are, and so does what people typed
        for (const id of [old('Cleo'), old('Eve'), now('Gus'), '5b1c7a4e-1111-4222-8333-444455556666']) expect(await rows(`SELECT 1 FROM "User" WHERE "id" = '${id}'`)).toHaveLength(1);
        expect((await one<{ message: string }>(`SELECT "message" FROM "Chat" WHERE "shapeId" = 'a'`)).message).toContain(old('Asha'));
    });

    it('joins two accounts of one person and loses nothing', async () => {
        await moveUserIds(db, people, RUN);
        const ben = now('Ben');
        expect(await one(`SELECT "name", "email" FROM "User" WHERE "id" = '${ben}'`)).toEqual({ name: 'Ben B.', email: 'ben@example.com' });
        expect(await rows(`SELECT "teamId", "role"::text FROM "TeamMember" WHERE "userId" = '${ben}' ORDER BY 1`)).toEqual([{ teamId: 1, role: 'ADMIN' }, { teamId: 2, role: 'ADMIN' }]);
        // Board 2 is their own, so they are no guest of it. In interview 3 the candidate must not become an interviewer.
        expect(await rows(`SELECT "roomId", "role"::text FROM "RoomMember" WHERE "userId" = '${ben}' ORDER BY 1`)).toEqual([{ roomId: 1, role: 'EDITOR' }, { roomId: 3, role: 'CANDIDATE' }, { roomId: 6, role: 'OWNER' }]);
        expect(await rows(`SELECT "body" FROM "InterviewNote" WHERE "authorId" = '${ben}' ORDER BY "interviewId"`)).toEqual([{ body: 'earlier\n\nlater' }, { body: 'only here' }]);
        expect(await rows(`SELECT "count" FROM "EmailUse" WHERE "userId" = '${ben}' ORDER BY "day"`)).toEqual([{ count: 5 }, { count: 1 }]);
        expect(await one(`SELECT "language", "roomId", "solvedAt"::date::text, "triedAt"::date::text FROM "DsaProgress" WHERE "userId" = '${ben}' AND "problemId" = 'two-sum'`))
            .toEqual({ language: 'cpp', roomId: 5, solvedAt: '2027-01-01', triedAt: '2027-01-03' });
        expect(await one(`SELECT (SELECT count(*)::int FROM "DsaSubmission" WHERE "userId" = '${ben}') AS "answers", (SELECT count(*)::int FROM "DsaDay" WHERE "userId" = '${ben}') AS "days",
            (SELECT count(*)::int FROM "InterviewReview" WHERE "authorId" = '${ben}') AS "scores", (SELECT count(*)::int FROM "Room" WHERE "adminId" = '${ben}') AS "rooms"`)).toEqual({ answers: 2, days: 2, scores: 2, rooms: 4 });
    });

    it('keeps a deletion that is not finished, under the new id', async () => {
        await moveUserIds(db, people, RUN);
        expect(await rows(`SELECT "email" FROM "User" WHERE "id" = '${now('Dev')}' AND "password" = 'deleted-account'`)).toEqual([{ email: 'pending-1@deleted.invalid' }]);
        // The deleted account of Finn does not swallow the other one
        expect(await rows(`SELECT "id" FROM "User" WHERE "id" IN ('${old('Finn')}', '${now('Finn')}')`)).toHaveLength(2);
    });

    it('does nothing the second time, and takes in what an old login wrote meanwhile', async () => {
        await moveUserIds(db, people, RUN);
        const after = await everything();
        const again = await moveUserIds(db, people, RUN);
        expect(again).toMatchObject({ renamed: 0, joined: 0, notHere: 44 });
        expect(await everything()).toEqual(after);

        // A server that still had the old key made the old account again
        await db.$executeRawUnsafe(`INSERT INTO "User" ("id", "email", "password", "name") VALUES ('${old('Asha')}', '${old('Asha')}@clerk.com', '', 'Asha')`);
        await db.$executeRawUnsafe(`INSERT INTO "Room" ("slug", "adminId") VALUES ('late board', '${old('Asha')}')`);
        expect(await moveUserIds(db, people, RUN)).toMatchObject({ renamed: 1, joined: 1 });
        expect(await one(`SELECT count(*)::int AS "n" FROM "Room" WHERE "adminId" = '${now('Asha')}'`)).toEqual({ n: 3 });
        expect(await one(`SELECT "email" FROM "User" WHERE "id" = '${now('Asha')}'`)).toEqual({ email: `${now('Asha')}@clerk.com` });
    });

    it('goes back', async () => {
        const without: People = { ...people, people: people.people.filter(p => p.old !== old('Ben')), onlyOld: [...people.onlyOld, old('Ben')], onlyNew: [...people.onlyNew, now('Ben')] };
        const before = await everything();
        await moveUserIds(db, without, { ...RUN, leaveBehind: 3 });
        // Gus and the second Ben have no login in development
        const report = await moveUserIds(db, without, { run: true, back: true, leaveBehind: 2 });
        expect(report.stranded.sort()).toEqual([now('Ben'), now('Gus')]);
        expect(await everything()).toEqual(before);

        // Joined accounts stay one, with everything in it
        await moveUserIds(db, people, RUN);
        await moveUserIds(db, people, { run: true, back: true, leaveBehind: 1 });
        expect(await one(`SELECT count(*)::int AS "n" FROM "Room" WHERE "adminId" = '${old('Ben')}'`)).toEqual({ n: 4 });
        expect(await rows(`SELECT 1 FROM "User" WHERE "id" = '${now('Ben')}'`)).toEqual([]);
    });

    it('waits for emails that are on their way', async () => {
        await db.$executeRawUnsafe(WAITING_EMAIL);
        expect(await moveUserIds(db, people)).toMatchObject({ renamed: 43, sealed: 1 });
        await expect(moveUserIds(db, people, RUN)).rejects.toThrow('1 emails are still waiting');
    });

    it('stops when the database has something that it does not know', async () => {
        await db.$executeRawUnsafe(`CREATE TABLE "Job" ("id" int PRIMARY KEY, "payload" jsonb, "askedBy" text, "ownerId" text)`);
        try {
            expect((await moveUserIds(db, people)).warnings).toContain('Job.payload is in this database and not in schema.prisma. It has no id of these people.');
            await db.$executeRawUnsafe(`INSERT INTO "Job" VALUES (1, '{"for": ["${old('Asha')}"]}', NULL, NULL)`);
            await expect(moveUserIds(db, people, RUN)).rejects.toThrow('Job.payload has ids of people in 1 rows');
            await db.$executeRawUnsafe(`UPDATE "Job" SET "payload" = '{}'`);
            await db.$executeRawUnsafe(`ALTER TABLE "Job" ADD CONSTRAINT "Job_owner" FOREIGN KEY ("ownerId") REFERENCES "User"("id")`);
            await expect(moveUserIds(db, people)).rejects.toThrow('Job_owner does not follow');
            await db.$executeRawUnsafe(`ALTER TABLE "Job" DROP CONSTRAINT "Job_owner", ADD CONSTRAINT "Job_owner" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON UPDATE CASCADE`);
            await db.$executeRawUnsafe(`CREATE UNIQUE INDEX "one_job" ON "Job" ("ownerId")`);
            await expect(moveUserIds(db, people)).rejects.toThrow('one_job allows one row for each person');
        } finally {
            await db.$executeRawUnsafe('DROP TABLE "Job"');
        }
    });

    it('does not start while a server is connected', async () => {
        const server = new PrismaClient({ datasourceUrl: textOf('move_a') });
        try {
            await server.$queryRawUnsafe('SELECT 1');
            await expect(moveUserIds(db, people, RUN)).rejects.toThrow('programs are connected');
            expect((await moveUserIds(db, people, { ...RUN, evenIfConnected: true })).ran).toBe(true);
        } finally {
            await server.$disconnect();
        }
    });

    it('needs the address and the name of the database from a person', async () => {
        const folder = mkdtempSync(join(tmpdir(), 'move-test-'));
        const file = join(folder, 'people.json');
        writeFileSync(file, JSON.stringify(people));
        const args = ['--database', textOf('move_a'), '--people', file];
        // It must not take the address from here
        process.env.DATABASE_URL = textOf('move_a');
        try {
            expect(type('move-user-ids.ts', ['--people', file], ['move_a'])).toMatchObject({ code: 1, out: expect.stringContaining('Say which database') });
            expect(type('move-user-ids.ts', args, ['move_b', ''])).toMatchObject({ code: 1, out: expect.stringContaining('That is not its name') });
            await db.$disconnect();
            const counted = type('move-user-ids.ts', args, ['move_a', '']);
            expect(counted.out).toContain('This was only a count');
            expect(counted.code).toBe(0);
            const ran = type('move-user-ids.ts', [...args, '--run', '--leave-behind', '2'], ['move_a', '']);
            expect(ran.out).toContain('Done. All ids are changed.');
            expect(ran.out).not.toContain('@example.com');
        } finally {
            delete process.env.DATABASE_URL;
            rmSync(folder, { recursive: true });
        }
    });
});
