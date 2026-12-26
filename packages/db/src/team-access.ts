import type { Prisma, TeamRole } from '@prisma/client';

/** A transaction, because leaving a team changes many tables that must agree. */
type Db = Prisma.TransactionClient;

/**
 * Why somebody could not be changed or taken out. `alone` and `not-alone`: leaving would, or would not, delete the
 * team, and the person was told something else. `no-heir`: nobody can take over their rounds.
 */
export class TeamError extends Error {
    readonly reason: 'last-admin' | 'not-admin' | 'alone' | 'not-alone' | 'no-heir';
    constructor(reason: TeamError['reason']) {
        super(`Team: ${reason}`);
        this.reason = reason;
    }
}

/** Ask the login service whose addresses these are, and call `leaveTeam` again. */
export class UnknownAddressError extends Error {
    readonly emails: string[];
    constructor(emails: string[]) {
        super('Whose addresses are these?');
        this.emails = emails;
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

/** For what only an admin may do. They can stop being one between their request and the lock. */
export async function lockTeamAsAdmin(db: Pick<Db, '$queryRaw' | 'teamMember'>, teamId: number, adminId: string): Promise<void> {
    await lockTeam(db, teamId);
    if (await teamRole(db, adminId, teamId) !== 'ADMIN') throw new TeamError('not-admin');
}

/** An admin becomes a member, or the other way round. false when that person is not in the team. */
export async function changeTeamRole(db: Db, teamId: number, userId: string, role: TeamRole, by: string): Promise<boolean> {
    await lockTeamAsAdmin(db, teamId, by);
    const now = await teamRole(db, userId, teamId);
    if (!now) return false;
    if (now === 'ADMIN' && role === 'MEMBER' && await db.teamMember.count({ where: { teamId, role: 'ADMIN' } }) === 1) throw new TeamError('last-admin');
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

export interface Leaving {
    /** Who asks for it: the person, or an admin */
    by: string;
    /** They know that they are alone, and that the team goes with them. */
    deleteTeam?: boolean;
    /**
     * Nothing can stop this one. The member who is in the team longest becomes admin when nobody else is one, and
     * rounds that nobody can take over leave the team with them.
     */
    accountDeleted?: boolean;
    /** Who has confirmed the address of a candidate. An address that is missing here gives an UnknownAddressError. */
    usersByEmail: ReadonlyMap<string, readonly string[]>;
}

/**
 * Takes someone out of a team. The rounds, scores and questions stay with the team, so whatever was theirs goes to
 * an admin first. null when they are not in the team.
 */
export async function leaveTeam(db: Db, teamId: number, userId: string, { by, deleteTeam, accountDeleted, usersByEmail }: Leaving): Promise<Left | null> {
    await lockTeam(db, teamId);
    const members = await db.teamMember.findMany({
        where: { teamId }, orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }], select: { userId: true, role: true }
    });
    if (by !== userId && !members.some(m => m.userId === by && m.role === 'ADMIN')) throw new TeamError('not-admin');
    if (!members.some(m => m.userId === userId)) return null;
    const others = members.filter(m => m.userId !== userId);
    if (!accountDeleted && !!deleteTeam !== !others.length) throw new TeamError(others.length ? 'not-alone' : 'alone');
    if (!others.length) {
        await db.team.delete({ where: { id: teamId }, select: { id: true } });
        return { teamDeleted: true, roomIds: [], reminderIds: [] };
    }
    if (!others.some(m => m.role === 'ADMIN')) {
        if (!accountDeleted) throw new TeamError('last-admin');
        others[0]!.role = 'ADMIN';
        await db.teamMember.update({ where: { teamId_userId: { teamId, userId: others[0]!.userId } }, data: { role: 'ADMIN' } });
    }
    const heirs = [...others.filter(m => m.role === 'ADMIN'), ...others.filter(m => m.role !== 'ADMIN')].map(m => m.userId);

    const rooms = await db.room.findMany({
        where: { interview: { teamId }, OR: [{ adminId: userId }, { members: { some: { userId, role: { in: ['OWNER', 'INTERVIEWER'] } } } }] },
        select: {
            id: true, adminId: true, members: { select: { userId: true, role: true } },
            interview: {
                select: {
                    id: true, reminderBatch: true, candidateEmail: true,
                    candidate: {
                        select: {
                            email: true,
                            interviews: { select: { room: { select: { members: { where: { role: 'CANDIDATE' }, select: { userId: true } } } } } }
                        }
                    }
                }
            }
        }
    });
    const addressesOf = ({ interview }: typeof rooms[number]) =>
        [interview?.candidateEmail, interview?.candidate?.email].filter(email => !!email).map(email => email!.toLowerCase());
    const unknown = rooms.filter(r => r.adminId === userId).flatMap(addressesOf).filter(email => !usersByEmail.has(email));
    if (unknown.length) throw new UnknownAddressError([...new Set(unknown)]);
    const roomIds: number[] = [], reminderIds: number[] = [];
    for (const room of rooms) {
        if (room.adminId === userId) {
            // Never to the candidate, who would then read what was written about them. They may only be booked by email, or
            // have been in another round.
            const candidates = new Set([
                ...room.members.filter(m => m.role === 'CANDIDATE').map(m => m.userId),
                ...(room.interview?.candidate?.interviews ?? []).flatMap(i => i.room.members.map(m => m.userId)),
                ...addressesOf(room).flatMap(email => usersByEmail.get(email)!)
            ]);
            const heir = heirs.find(id => !candidates.has(id));
            if (!heir) {
                if (!accountDeleted) throw new TeamError('no-heir');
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
