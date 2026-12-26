import { Router } from 'express';
import type { Request } from 'express';
import { DSA_PROBLEM_IDS, DsaProgressSchema, MAX_SUBMISSIONS, type DsaProgress, type DsaProgressList, type DsaSubmission } from '@repo/common/dsa';
import { parseRoomKey } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
import { holdAccount } from '@repo/db/user-sync';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { isPracticeRoom, newPracticeRoom } from './room-name.js';

const fields = { problemId: true, triedAt: true, solvedAt: true, language: true, roomId: true } as const;
interface Row { problemId: string; triedAt: Date | null; solvedAt: Date | null; language: string | null; roomId: number | null }

const view = ({ triedAt, solvedAt, language, ...row }: Row): DsaProgress => ({
    ...row,
    triedAt: triedAt && triedAt.toISOString(),
    solvedAt: solvedAt && solvedAt.toISOString(),
    language: language as DsaProgress['language']
});

const DAY_MS = 24 * 60 * 60_000;
/** For one person, over all problems. Keeps the small database from filling up. */
const MAX_SUBMISSIONS_IN_ALL = 1000;

const submissionFields = { id: true, language: true, passed: true, total: true, accepted: true, createdAt: true } as const;
const submissionView = <T extends { language: string; createdAt: Date }>(row: T) => ({
    ...row, language: row.language as DsaSubmission['language'], createdAt: row.createdAt.toISOString()
});
const NEWEST = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

function problemOf(req: Request): string {
    const problemId = req.params.problemId as string;
    if (!(DSA_PROBLEM_IDS as readonly string[]).includes(problemId)) throw new HttpError(404, 'Problem not found');
    return problemId;
}

const roomFields = { id: true, slug: true, visibility: true, adminId: true, interview: { select: { id: true } }, codeDocument: { select: { state: true } } } as const;

/** The room behind the practice page of one person and one problem. The first visit makes it. */
async function practiceRoomOf(userId: string, problemId: string): Promise<number> {
    const where = { userId_problemId: { userId, problemId } };
    const known = await prismaClient.dsaProgress.findUnique({ where, select: { room: { select: { id: true, slug: true, visibility: true } } } });
    if (known?.room && isPracticeRoom(known.room)) return known.room.id;

    return prismaClient.$transaction(async tx => {
        await holdAccount(tx, userId);
        await tx.dsaProgress.createMany({ data: [{ userId, problemId }], skipDuplicates: true });
        // Two windows that open together must get the same room, so the second one waits here
        await tx.$queryRaw`SELECT 1 FROM "DsaProgress" WHERE "userId" = ${userId} AND "problemId" = ${problemId} FOR UPDATE`;
        const old = (await tx.dsaProgress.findUnique({ where, select: { room: { select: roomFields } } }))?.room;
        if (old && isPracticeRoom(old)) return old.id;

        // An ordinary board that was used for this problem stays as it is. Its code comes along.
        const code = old?.adminId === userId && !old.interview ? old.codeDocument : null;
        const room = await tx.room.create({
            data: { ...newPracticeRoom(), adminId: userId, ...(code && { codeDocument: { create: { state: code.state } } }) },
            select: { id: true }
        });
        await tx.dsaProgress.update({ where, data: { roomId: room.id } });
        return room.id;
    });
}

/** Somewhere on earth it can be a day earlier or later than here. Any other date comes from a wrong clock. */
function dayOf(date: string | undefined, now: Date) {
    const day = date ? new Date(date) : null;
    return day && Math.abs(day.getTime() + DAY_MS / 2 - now.getTime()) <= 1.5 * DAY_MS ? day : null;
}

/** Deletes the oldest answers. The last accepted one of a problem stays, however many failed after it. */
async function deleteOldSubmissions(userId: string, problemId: string) {
    const old = await prismaClient.dsaSubmission.findMany({
        where: { userId, problemId }, orderBy: NEWEST, skip: MAX_SUBMISSIONS, select: { id: true }
    });
    if (old.length) {
        const accepted = await prismaClient.dsaSubmission.findFirst({ where: { userId, problemId, accepted: true }, orderBy: NEWEST, select: { id: true } });
        await prismaClient.dsaSubmission.deleteMany({ where: { userId, id: { in: old.map(s => s.id).filter(id => id !== accepted?.id) } } });
    }
    const tooMany = await prismaClient.dsaSubmission.findMany({ where: { userId }, orderBy: NEWEST, skip: MAX_SUBMISSIONS_IN_ALL, select: { id: true } });
    if (tooMany.length) await prismaClient.dsaSubmission.deleteMany({ where: { userId, id: { in: tooMany.map(s => s.id) } } });
}

/** What someone solved. Everything is limited to the person asking, also when they are in a room of somebody else. */
export function createDsaRouter(): Router {
    const router = Router();
    router.use(middleware);

    router.get('/progress', handle(async (req): Promise<DsaProgressList> => {
        const userId = userIdOf(req);
        const [rows, days] = await Promise.all([
            prismaClient.dsaProgress.findMany({ where: { userId }, select: fields }),
            prismaClient.dsaDay.findMany({ where: { userId }, orderBy: { day: 'desc' }, select: { day: true } })
        ]);
        return { progress: rows.map(view), days: days.map(({ day }) => day.toISOString().slice(0, 10)) };
    }));

    router.get('/submissions/:problemId', handle(async (req): Promise<{ submissions: DsaSubmission[] }> => {
        const rows = await prismaClient.dsaSubmission.findMany({
            where: { userId: userIdOf(req), problemId: problemOf(req) }, orderBy: NEWEST, select: submissionFields
        });
        return { submissions: rows.map(submissionView) };
    }));

    router.get('/submissions/:problemId/:id', handle(async (req): Promise<{ submission: DsaSubmission & { code: string } }> => {
        const row = await prismaClient.dsaSubmission.findFirst({
            where: { userId: userIdOf(req), problemId: problemOf(req), id: req.params.id as string }, select: { ...submissionFields, code: true }
        });
        if (!row) throw new HttpError(404, 'Submission not found');
        return { submission: submissionView(row) };
    }));

    router.post('/practice/:problemId', handle(async (req): Promise<{ roomId: number }> =>
        ({ roomId: await practiceRoomOf(userIdOf(req), problemOf(req)) })));

    router.put('/progress/:problemId', handle(async (req): Promise<{ progress: DsaProgress }> => {
        const userId = userIdOf(req);
        const problemId = problemOf(req);
        const { room: key, result } = parse(DsaProgressSchema, req.body);

        const where = parseRoomKey(key);
        const room = where && await prismaClient.room.findUnique({
            where, select: { interview: { select: { id: true } } }
        });
        // In an interview the result belongs to the interview. The answer is the same as for a room that is not there.
        if (!room || room.interview) throw new HttpError(409, 'Progress is not saved in this room');

        const now = new Date();
        const day = dayOf(result.day, now);
        // Not the room: their code for this problem is behind the practice page, wherever they press Submit
        const change = { triedAt: now, language: result.language };
        // All or nothing, so that the mark, the answer and the day always agree
        const saved = await prismaClient.$transaction(async tx => {
            await holdAccount(tx, userId);
            const row = await tx.dsaProgress.upsert({
                where: { userId_problemId: { userId, problemId } },
                create: { userId, problemId, ...change, ...(result.solved && { solvedAt: now }) },
                update: change,
                select: fields
            });
            // Only an empty one, so that two windows cannot move the first date
            if (result.solved) await tx.dsaProgress.updateMany({ where: { userId, problemId, solvedAt: null }, data: { solvedAt: now } });
            if (day) await tx.dsaDay.createMany({ data: { userId, day }, skipDuplicates: true });
            if (result.submission) {
                await tx.dsaSubmission.createMany({
                    data: { ...result.submission, userId, problemId, language: result.language, accepted: result.solved },
                    skipDuplicates: true
                });
            }
            return row;
        });
        const row: Row = result.solved && !saved.solvedAt ? { ...saved, solvedAt: now } : saved;
        if (result.submission) {
            await deleteOldSubmissions(userId, problemId).catch(e => console.warn('Could not delete old submissions:', e?.code ?? e));
        }
        return { progress: view(row) };
    }));

    return router;
}
