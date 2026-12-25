import type { PrismaClient, RoomRole, RoomVisibility } from '@prisma/client';

/** GUEST: a signed-in user who opened a board without a secret link, and is not a member of it. */
export type RoomAccessRole = RoomRole | 'GUEST';

export type RoomAccess =
    /** `canEdit`: may change the board, notes and code. When a candidate may do that is in interview-access.ts. */
    | { status: 'ok'; roomId: number; role: RoomAccessRole; canEdit: boolean }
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

interface RoomRow {
    id: number;
    adminId: string;
    visibility: RoomVisibility;
    shareKey: string | null;
}

/** The rule itself, for callers that ask about many people at once. `member` is this person's own row. */
export function accessTo(room: RoomRow | null | undefined, userId: string, member: { role: RoomRole } | undefined): RoomAccess {
    if (!room) return { status: 'missing' };
    const as = (role: RoomAccessRole): RoomAccess => ({ status: 'ok', roomId: room.id, role, canEdit: role !== 'VIEWER' });

    // Rooms created before RoomMember existed only have adminId.
    if (room.adminId === userId) return as('OWNER');
    if (member) return as(member.role);

    // With a secret link, people become members by using it. See POST /rooms/:roomId/join.
    return room.visibility === 'LINK' && room.shareKey === null ? as('GUEST') : { status: 'denied' };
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
            shareKey: true,
            members: { where: { userId }, select: { role: true } }
        }
    });
    return accessTo(room, userId, room?.members[0]);
}
