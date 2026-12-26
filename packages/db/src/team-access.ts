import type { Prisma, TeamRole } from '@prisma/client';

/** A transaction, because leaving a team changes many tables that must agree. */
type Db = Prisma.TransactionClient;

export class LastAdminError extends Error {
    constructor() {
        super('A team needs an admin');
    }
}

/** null for a team that does not exist too, so that nobody can find out which ones do. */
export async function teamRole(db: Pick<Db, 'teamMember'>, userId: string, teamId: number): Promise<TeamRole | null> {
    const member = await db.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } }, select: { role: true } });
    return member?.role ?? null;
}

/** Everyone who changes who is in the team, or who relies on it, waits here for the others. */
export async function lockTeam(db: Pick<Db, '$queryRaw'>, teamId: number): Promise<void> {
    await db.$queryRaw`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR UPDATE`;
}

/** An admin becomes a member, or the other way round. false when that person is not in the team. */
export async function changeTeamRole(db: Db, teamId: number, userId: string, role: TeamRole): Promise<boolean> {
    await lockTeam(db, teamId);
    const now = await teamRole(db, userId, teamId);
    if (!now) return false;
    if (now === 'ADMIN' && role === 'MEMBER' && await db.teamMember.count({ where: { teamId, role: 'ADMIN' } }) === 1) throw new LastAdminError();
    await db.teamMember.update({ where: { teamId_userId: { teamId, userId } }, data: { role } });
    return true;
}

export interface Left {
    /** They were alone, so the team is gone. Their rounds and questions are their own again. */
    teamDeleted: boolean;
    /** The rooms they can no longer enter */
    roomIds: number[];
    /** Interviews whose reminders went to them. Those are out of use, so call syncReminders, which writes to the new owner. */
    reminderIds: number[];
}

/**
 * Takes someone out of a team. The rounds, scores and questions stay with the team, so whatever was theirs goes to
 * an admin first. null when they are not in the team.
 *
 * `mustLeave` is for a deleted account: the member who is in the team longest becomes admin when nobody else is one.
 */
export async function leaveTeam(db: Db, teamId: number, userId: string, mustLeave = false): Promise<Left | null> {
    await lockTeam(db, teamId);
    const members = await db.teamMember.findMany({
        where: { teamId }, orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }], select: { userId: true, role: true }
    });
    if (!members.some(m => m.userId === userId)) return null;
    const others = members.filter(m => m.userId !== userId);
    if (!others.length) {
        await db.team.delete({ where: { id: teamId }, select: { id: true } });
        return { teamDeleted: true, roomIds: [], reminderIds: [] };
    }
    if (!others.some(m => m.role === 'ADMIN')) {
        if (!mustLeave) throw new LastAdminError();
        others[0]!.role = 'ADMIN';
        await db.teamMember.update({ where: { teamId_userId: { teamId, userId: others[0]!.userId } }, data: { role: 'ADMIN' } });
    }
    const heirs = [...others.filter(m => m.role === 'ADMIN'), ...others.filter(m => m.role !== 'ADMIN')].map(m => m.userId);

    const rooms = await db.room.findMany({
        where: { interview: { teamId }, OR: [{ adminId: userId }, { members: { some: { userId, role: { in: ['OWNER', 'INTERVIEWER'] } } } }] },
        select: { id: true, adminId: true, members: { select: { userId: true, role: true } }, interview: { select: { id: true, reminderBatch: true } } }
    });
    const roomIds: number[] = [], reminderIds: number[] = [];
    for (const room of rooms) {
        if (room.adminId === userId) {
            // Never to the candidate of this round, who would then read what was written about them
            const heir = heirs.find(id => !room.members.some(m => m.userId === id && m.role === 'CANDIDATE'));
            if (!heir) {
                await db.interview.update({ where: { roomId: room.id }, data: { teamId: null, candidateId: null }, select: { id: true } });
                continue;
            }
            await db.room.update({ where: { id: room.id }, data: { adminId: heir }, select: { id: true } });
            const { id, reminderBatch } = room.interview!;
            if (reminderBatch) {
                // Only if it is still this one: a change of the plan may have taken it out of use just now
                await db.interview.updateMany({ where: { id, reminderBatch }, data: { reminderBatch: null, oldReminders: { push: reminderBatch } } });
                reminderIds.push(id);
            }
            // Someone who interviews in this round stays an interviewer here, and still has to score before they see other scores
            await db.roomMember.upsert({
                where: { roomId_userId: { roomId: room.id, userId: heir } }, update: {}, create: { roomId: room.id, userId: heir, role: 'OWNER' }
            });
        }
        roomIds.push(room.id);
    }
    await db.roomMember.deleteMany({ where: { userId, roomId: { in: roomIds }, role: { not: 'CANDIDATE' } } });
    // They may still have these links
    await db.roomInvite.deleteMany({ where: { createdById: userId, usedAt: null, roomId: { in: roomIds } } });
    await db.teamInvite.deleteMany({ where: { createdById: userId, usedAt: null, teamId } });
    await db.interviewQuestion.updateMany({ where: { teamId, ownerId: userId }, data: { ownerId: heirs[0]! } });
    await db.teamMember.delete({ where: { teamId_userId: { teamId, userId } } });
    return { teamDeleted: false, roomIds, reminderIds };
}

export type ResultsView = 'all' | 'score-first' | 'none';

/** What someone in the team may see of the scores and notes of one round. The live room has its own rule, in access.ts. */
export function resultsFor(
    { userId, role, isCandidate }: { userId: string; role: TeamRole; /** By membership in any round with this person, or by email */ isCandidate: boolean },
    round: { adminId: string; members: { userId: string; role: string }[]; scoredBy: (string | null)[] }
): ResultsView {
    if (isCandidate) return 'none';
    const inRoom = round.members.find(m => m.userId === userId)?.role;
    if (inRoom === 'CANDIDATE') return 'none';
    // Before everything else: an admin who interviews in this round scores first, like everyone
    if (inRoom === 'INTERVIEWER') return round.scoredBy.includes(userId) ? 'all' : 'score-first';
    return role === 'ADMIN' || round.adminId === userId ? 'all' : 'none';
}
