import { Router } from 'express';
import type { Request } from 'express';
import { RenameBoardSchema, type Board, type BoardList } from '@repo/common/board';
import { prismaClient } from '@repo/db/client';
import { deleteRoomRecordings } from './calls.js';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { boardName, practiceRooms } from './room-name.js';

const MAX_BOARDS = 500;
const NOT_FOUND = 'Board not found';
const fields = { id: true, slug: true, title: true, createdAt: true, lastOpenedAt: true } as const;

const view = (room: { id: number; slug: string; title: string | null; createdAt: Date; lastOpenedAt: Date | null }): Board => ({
    roomId: room.id,
    title: boardName(room),
    createdAt: room.createdAt.toISOString(),
    lastOpenedAt: room.lastOpenedAt && room.lastOpenedAt.toISOString()
});

/** A board this person made. One of somebody else looks as if it does not exist, and so does an interview. */
const ownBoard = (req: Request) => ({
    id: rowId(req.params.roomId as string, NOT_FOUND), adminId: userIdOf(req), interview: null
});

/** Everything in the room. Chats and messages do not go with it by themselves. */
async function deleteRows(id: number) {
    for (let attempt = 1; ; attempt++) {
        try {
            await prismaClient.$transaction([
                prismaClient.chat.deleteMany({ where: { roomId: id } }),
                prismaClient.roomMessage.deleteMany({ where: { roomId: id } }),
                prismaClient.room.deleteMany({ where: { id } })
            ]);
            return;
        } catch (e) {
            // Someone drew something between the steps
            if ((e as { code?: unknown } | null)?.code !== 'P2003' || attempt === 5) throw e;
        }
    }
}

/** The boards someone made. Interviews have their own list. */
export function createRoomsRouter(): Router {
    const router = Router();

    router.get('/', middleware, handle(async (req): Promise<BoardList> => {
        const rooms = await prismaClient.room.findMany({
            // Practice has its own page
            where: { adminId: userIdOf(req), interview: null, NOT: practiceRooms },
            orderBy: [{ lastOpenedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
            take: MAX_BOARDS + 1,
            select: fields
        });
        return { boards: rooms.slice(0, MAX_BOARDS).map(view), more: rooms.length > MAX_BOARDS };
    }));

    router.patch('/:roomId', middleware, handle(async (req): Promise<{ board: Board }> => {
        const where = ownBoard(req);
        const { title } = parse(RenameBoardSchema, req.body);
        const { count } = await prismaClient.room.updateMany({ where, data: { title: title || null } });
        const room = count ? await prismaClient.room.findUnique({ where: { id: where.id }, select: fields }) : null;
        if (!room) throw new HttpError(404, NOT_FOUND);
        return { board: view(room) };
    }));

    router.delete('/:roomId', middleware, handle(async req => {
        const room = await prismaClient.room.findFirst({ where: ownBoard(req), select: { id: true } });
        if (!room) throw new HttpError(404, NOT_FOUND);
        // First, because without the rows nobody could find the files any more
        await deleteRoomRecordings(room.id);
        await deleteRows(room.id);
        return { success: true };
    }));

    return router;
}
