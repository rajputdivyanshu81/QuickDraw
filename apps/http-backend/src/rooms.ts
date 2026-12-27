import { Router } from 'express';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { RenameBoardSchema, type Board, type BoardList } from '@repo/common/board';
import { ChangePersonSchema, ChangeSharingSchema, JoinBoardSchema, SHARED_ROLES, type SharedPerson, type SharedRole, type Sharing } from '@repo/common/share';
import { getRoomAccess } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
import { newShareKey } from '@repo/db/share-key';
import { deleteRoomRecordings, removeFromCall } from './calls.js';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { deleteRoomPictures } from './pictures.js';
import { boardName, practiceRooms } from './room-name.js';
import { limitOf } from './shared.js';

const MAX_BOARDS = 500;
const MAX_PEOPLE = 500;
const FULL = `This board already has ${MAX_PEOPLE} people. Ask the owner to remove someone first.`;
const NOT_FOUND = 'Board not found';
const OLD_LINK = 'This link does not work any more. Ask the owner of the board for the new one.';
const sharedRoles = { in: [...SHARED_ROLES] };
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

/** A room whose sharing this person decides: a board they made, or their own design practice. Company interviews have invitations. */
const ownShared = (req: Request) => ({
    id: rowId(req.params.roomId as string, NOT_FOUND), adminId: userIdOf(req), visibility: 'LINK' as const
});

const loadPeople = async (roomId: number): Promise<SharedPerson[]> => (await prismaClient.roomMember.findMany({
    where: { roomId, role: sharedRoles }, orderBy: { createdAt: 'asc' }, take: MAX_PEOPLE,
    select: { userId: true, role: true, user: { select: { name: true } } }
})).map(({ userId, role, user }) => ({ userId, name: user.name, role: role as SharedRole }));

async function loadSharing(req: Request): Promise<Sharing> {
    const room = await prismaClient.room.findFirst({ where: ownShared(req), select: { id: true, linkAccess: true, shareKey: true } });
    if (!room) throw new HttpError(404, NOT_FOUND);
    return { linkAccess: room.linkAccess, key: room.shareKey, people: await loadPeople(room.id) };
}

const sameKey = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Makes someone who has the secret link a member. Whoever is one already keeps the role they have. */
async function joinWithKey(userId: string, roomId: number, key: string): Promise<{ joined: boolean }> {
    const isInside = async () => (await getRoomAccess(prismaClient, userId, String(roomId))).status === 'ok';
    if (await isInside()) return { joined: false };

    const room = await prismaClient.room.findUnique({ where: { id: roomId }, select: { visibility: true, linkAccess: true, shareKey: true } });
    // Whether such a board exists is nobody's business
    if (!room?.shareKey || room.visibility !== 'LINK' || !sameKey(room.shareKey, key)) throw new HttpError(410, OLD_LINK);
    const { linkAccess } = room;
    if (linkAccess === 'NONE') throw new HttpError(403, 'The owner of this board lets nobody new in. Ask them to change that.');

    try {
        await prismaClient.$transaction(async tx => {
            // Changes nothing, but locks the row: the owner may be replacing the link at this moment
            const { count } = await tx.room.updateMany({ where: { id: roomId, shareKey: key, linkAccess }, data: { linkAccess } });
            if (count === 0) throw new HttpError(410, OLD_LINK);
            // The owner has to be able to see and remove everyone
            if (await tx.roomMember.count({ where: { roomId, role: sharedRoles } }) >= MAX_PEOPLE) throw new HttpError(409, FULL);
            await tx.roomMember.create({ data: { roomId, userId, role: linkAccess === 'EDIT' ? 'EDITOR' : 'VIEWER' } });
        });
    } catch (e) {
        // In two windows at once
        if ((e as { code?: unknown } | null)?.code === 'P2002' && await isInside()) return { joined: false };
        throw e;
    }
    return { joined: true };
}

/** Everything in the room. Chats and messages do not go with it by themselves. */
export async function deleteRows(id: number) {
    // First, so that the room stays when this fails and it can be tried again
    await deleteRoomPictures(id);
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
        const userId = userIdOf(req);
        const [rooms, shared] = await Promise.all([
            prismaClient.room.findMany({
                // Practice has its own page
                where: { adminId: userId, interview: null, NOT: practiceRooms },
                orderBy: [{ lastOpenedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
                take: MAX_BOARDS + 1,
                select: fields
            }),
            prismaClient.roomMember.findMany({
                where: { userId, role: sharedRoles },
                orderBy: { createdAt: 'desc' },
                take: MAX_BOARDS,
                select: { role: true, createdAt: true, room: { select: { id: true, slug: true, title: true, admin: { select: { name: true } } } } }
            })
        ]);
        return {
            boards: rooms.slice(0, MAX_BOARDS).map(view), more: rooms.length > MAX_BOARDS,
            shared: shared.map(({ role, createdAt, room }) => ({
                roomId: room.id, title: boardName(room), ownerName: room.admin.name, canEdit: role === 'EDITOR', joinedAt: createdAt.toISOString()
            }))
        };
    }));

    // The key is in the body, so that it stays out of request logs
    const joinLimiter = limitOf('join-room', {
        windowMs: 60 * 1000,
        limit: 20,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts, please try again in a minute' }
    });
    router.post('/:roomId/join', middleware, joinLimiter, handle(async req => {
        const id = rowId(req.params.roomId as string, NOT_FOUND);
        return joinWithKey(userIdOf(req), id, parse(JoinBoardSchema, req.body).key);
    }));

    /** Leaves a board that somebody else shared. */
    router.delete('/:roomId/membership', middleware, handle(async req => {
        const roomId = rowId(req.params.roomId as string, NOT_FOUND), userId = userIdOf(req);
        const { count } = await prismaClient.roomMember.deleteMany({ where: { roomId, userId, role: sharedRoles } });
        if (count === 0) throw new HttpError(404, NOT_FOUND);
        void removeFromCall(roomId, userId);
        return { success: true };
    }));

    // Afterwards the owner's browser sends `sharing_changed` over the socket, so that it counts at once.
    router.get('/:roomId/sharing', middleware, handle(loadSharing));

    router.put('/:roomId/sharing', middleware, handle(async (req): Promise<Sharing> => {
        const where = ownShared(req);
        const { linkAccess, newLink } = parse(ChangeSharingSchema, req.body);
        await prismaClient.$transaction([
            ...(linkAccess ? [prismaClient.room.updateMany({ where, data: { linkAccess } })] : []),
            // An older board gets its first secret link with any change
            prismaClient.room.updateMany({ where: { ...where, ...(!newLink && { shareKey: null }) }, data: { shareKey: newShareKey() } })
        ]);
        return loadSharing(req);
    }));

    router.put('/:roomId/people/:userId', middleware, handle(async (req): Promise<Sharing> => {
        const room = ownShared(req);
        const { role } = parse(ChangePersonSchema, req.body);
        const { count } = await prismaClient.roomMember.updateMany({
            where: { roomId: room.id, userId: req.params.userId as string, role: sharedRoles, room }, data: { role }
        });
        if (count === 0) throw new HttpError(404, 'This person is not on the board any more');
        return loadSharing(req);
    }));

    router.delete('/:roomId/people/:userId', middleware, handle(async (req): Promise<Sharing> => {
        const where = ownShared(req), userId = req.params.userId as string;
        await prismaClient.$transaction(async tx => {
            // The link first: whoever is joining with the old one at this moment waits, and is then refused
            const { count } = await tx.room.updateMany({ where, data: { shareKey: newShareKey() } });
            if (count === 0) throw new HttpError(404, NOT_FOUND);
            await tx.roomMember.deleteMany({ where: { roomId: where.id, userId, role: sharedRoles } });
        });
        void removeFromCall(where.id, userId);
        return loadSharing(req);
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
