import type { PrismaClient, RoomRole } from '@prisma/client';

/** GUEST: a signed-in user who opened a LINK room without being a member of it. */
export type RoomAccessRole = RoomRole | 'GUEST';

export type RoomAccess =
    | { status: 'ok'; roomId: number; role: RoomAccessRole }
    | { status: 'missing' }
    | { status: 'denied' };

const MAX_INT4 = 2147483647;

/** All-digit keys are room ids. Anything else is a slug. */
export function parseRoomKey(key: string): { id: number } | { slug: string } | null {
    if (!key) return null;
    if (!/^\d+$/.test(key)) return { slug: key };
    const id = Number(key);
    return id > 0 && id <= MAX_INT4 ? { id } : null;
}

/**
 * The only place that decides who may enter a room. HTTP, voice and WebSocket
 * code must all go through it.
 */
export async function getRoomAccess(
    db: Pick<PrismaClient, 'room'>,
    userId: string,
    key: string
): Promise<RoomAccess> {
    const where = parseRoomKey(key);
    if (!where || !userId) return { status: 'missing' };

    const room = await db.room.findUnique({
        where,
        select: {
            id: true,
            adminId: true,
            visibility: true,
            members: { where: { userId }, select: { role: true } }
        }
    });
    if (!room) return { status: 'missing' };

    // Rooms created before RoomMember existed only have adminId.
    if (room.adminId === userId) return { status: 'ok', roomId: room.id, role: 'OWNER' };

    const member = room.members[0];
    if (member) return { status: 'ok', roomId: room.id, role: member.role };

    if (room.visibility === 'LINK') return { status: 'ok', roomId: room.id, role: 'GUEST' };
    return { status: 'denied' };
}
