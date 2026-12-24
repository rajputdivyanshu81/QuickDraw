import { Router } from 'express';
import type { Request } from 'express';
import { DSA_PROBLEM_IDS, DsaProgressSchema, type DsaProgress } from '@repo/common/dsa';
import { parseRoomKey } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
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

/** What someone solved. Everything is limited to the person asking, also when they are in a room of somebody else. */
export function createDsaRouter(): Router {
    const router = Router();
    router.use(middleware);

    router.get('/progress', handle(async (req): Promise<{ progress: DsaProgress[] }> => {
        const rows = await prismaClient.dsaProgress.findMany({ where: { userId: userIdOf(req) }, select: fields });
        return { progress: rows.map(view) };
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
        const change = { triedAt: now, language: result.language };
        // Not the room: their code for this problem is behind the practice page, wherever they press Submit
        let row: Row = await prismaClient.dsaProgress.upsert({
            where: { userId_problemId: { userId, problemId } },
            create: { userId, problemId, ...change, ...(result.solved && { solvedAt: now }) },
            update: change,
            select: fields
        });
        if (result.solved && !row.solvedAt) {
            // Asks again for an empty one, so that two windows cannot move the first date
            await prismaClient.dsaProgress.updateMany({ where: { userId, problemId, solvedAt: null }, data: { solvedAt: now } });
            row = { ...row, solvedAt: now };
        }
        return { progress: view(row) };
    }));

    return router;
}
