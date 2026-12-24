import { Router } from 'express';
import { DSA_PROBLEM_IDS, DsaProgressSchema, type DsaProgress } from '@repo/common/dsa';
import { parseRoomKey } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';

const fields = { problemId: true, triedAt: true, solvedAt: true, language: true, roomId: true } as const;
interface Row { problemId: string; triedAt: Date | null; solvedAt: Date | null; language: string | null; roomId: number | null }

const view = ({ triedAt, solvedAt, language, ...row }: Row): DsaProgress => ({
    ...row,
    triedAt: triedAt && triedAt.toISOString(),
    solvedAt: solvedAt && solvedAt.toISOString(),
    language: language as DsaProgress['language']
});

/** What someone solved. Everything is limited to the person asking, also when they are in a room of somebody else. */
export function createDsaRouter(): Router {
    const router = Router();
    router.use(middleware);

    router.get('/progress', handle(async (req): Promise<{ progress: DsaProgress[] }> => {
        const rows = await prismaClient.dsaProgress.findMany({ where: { userId: userIdOf(req) }, select: fields });
        return { progress: rows.map(view) };
    }));

    router.put('/progress/:problemId', handle(async (req): Promise<{ progress: DsaProgress }> => {
        const userId = userIdOf(req);
        const problemId = req.params.problemId as string;
        if (!(DSA_PROBLEM_IDS as readonly string[]).includes(problemId)) throw new HttpError(404, 'Problem not found');
        const { room: key, result } = parse(DsaProgressSchema, req.body);

        const where = parseRoomKey(key);
        const room = where && await prismaClient.room.findUnique({
            where, select: { id: true, adminId: true, interview: { select: { id: true } } }
        });
        // In an interview the result belongs to the interview. The answer is the same as for a room that is not there.
        if (!room || room.interview) throw new HttpError(409, 'Progress is not saved in this room');

        const now = new Date();
        const save = (board: { roomId?: number }) => {
            const change = { ...board, ...(result && { triedAt: now, language: result.language }) };
            return prismaClient.dsaProgress.upsert({
                where: { userId_problemId: { userId, problemId } },
                create: { userId, problemId, ...change, ...(result?.solved && { solvedAt: now }) },
                update: change,
                select: fields
            });
        };
        let row: Row;
        try {
            // Only their own board, because the owner of another one can take it away from them
            row = await save(room.adminId === userId ? { roomId: room.id } : {});
        } catch (e) {
            // The board was deleted a moment ago
            if ((e as { code?: unknown } | null)?.code !== 'P2003') throw e;
            row = await save({});
        }
        if (result?.solved && !row.solvedAt) {
            // Asks again for an empty one, so that two windows cannot move the first date
            await prismaClient.dsaProgress.updateMany({ where: { userId, problemId, solvedAt: null }, data: { solvedAt: now } });
            row = { ...row, solvedAt: now };
        }
        return { progress: view(row) };
    }));

    return router;
}
