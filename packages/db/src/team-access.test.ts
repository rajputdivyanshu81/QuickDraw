import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UnknownAddressError, changeTeamRole, leaveTeam, resultsFor, type Leaving } from './team-access';

describe('who sees the scores of a round', () => {
    const see = (role: 'ADMIN' | 'MEMBER', place?: string, more: { scored?: boolean; isOwner?: boolean; isCandidate?: boolean } = {}) => resultsFor(
        { userId: 'u', role, isCandidate: !!more.isCandidate },
        { adminId: more.isOwner ? 'u' : 'x', members: place ? [{ userId: 'u', role: place }] : [], scoredBy: ['x', null, ...(more.scored ? ['u'] : [])] }
    );
    it.each([
        ['an admin who is not in it', see('ADMIN'), 'all'],
        ['a member who is not in it', see('MEMBER'), 'none'],
        ['the owner', see('MEMBER', 'OWNER', { isOwner: true }), 'all'],
        ['an interviewer without a score', see('MEMBER', 'INTERVIEWER'), 'score-first'],
        ['an interviewer with a score', see('MEMBER', 'INTERVIEWER', { scored: true }), 'all'],
        ['an admin who interviews and has not scored', see('ADMIN', 'INTERVIEWER'), 'score-first'],
        ['an interviewer who got the round from someone who left', see('ADMIN', 'INTERVIEWER', { isOwner: true }), 'score-first'],
        ['the candidate, as an admin', see('ADMIN', 'CANDIDATE'), 'none'],
        ['the candidate, known by email', see('ADMIN', undefined, { isOwner: true, isCandidate: true }), 'none']
    ])('%s', (_, result, expected) => expect(result).toBe(expected));
});

describe('leaving', () => {
    let members: { userId: string; role: string }[];
    let rooms: { id: number; adminId: string; members: { userId: string; role: string }[]; interview: { id: number; reminderBatch: string | null; candidateEmail?: string; candidate?: object } }[];
    const fn = () => vi.fn<(q: any) => Promise<any>>(async () => ({}));
    const db = {
        $queryRaw: vi.fn(),
        team: { delete: fn() }, room: { findMany: fn(), update: fn() }, interview: { update: fn(), updateMany: fn() }, interviewQuestion: { updateMany: fn() },
        roomMember: { upsert: fn(), deleteMany: fn() }, roomInvite: { deleteMany: fn() }, teamInvite: { deleteMany: fn() },
        teamMember: { findMany: fn(), findUnique: fn(), count: fn(), update: fn(), delete: fn() }
    };
    beforeEach(() => {
        vi.clearAllMocks();
        members = [{ userId: 'ann', role: 'ADMIN' }, { userId: 'bob', role: 'MEMBER' }, { userId: 'cat', role: 'ADMIN' }];
        rooms = [{ id: 1, adminId: 'ann', members: [{ userId: 'ann', role: 'OWNER' }], interview: { id: 10, reminderBatch: 'b1' } }, { id: 2, adminId: 'bob', members: [{ userId: 'ann', role: 'INTERVIEWER' }], interview: { id: 20, reminderBatch: 'b2' } }];
        db.teamMember.findMany.mockImplementation(async () => members.map(m => ({ ...m })));
        db.teamMember.findUnique.mockImplementation(async ({ where }) => members.find(m => m.userId === where.teamId_userId.userId) ?? null);
        db.teamMember.count.mockImplementation(async () => members.filter(m => m.role === 'ADMIN').length);
        db.room.findMany.mockImplementation(async () => rooms);
    });
    const leave = (who: string, how: Partial<Leaving> = {}) => leaveTeam(db as never, 5, who, { by: who, usersByEmail: new Map(), ...how });
    const refused = (reason: string) => expect.objectContaining({ reason });
    /** One round of ann, who has bob and cat (an admin) as heirs */
    const oneRound = (interview: object = {}, members: { userId: string; role: string }[] = []) => {
        rooms = [{ id: 1, adminId: 'ann', members, interview: { id: 10, reminderBatch: null, ...interview } }];
    };
    const heir = () => db.room.update.mock.calls[0]?.[0].data.adminId;

    it('hands rounds and questions to an admin, and closes the rooms', async () => {
        expect(await leave('ann')).toEqual({ teamDeleted: false, roomIds: [1, 2], reminderIds: [10] });
        // Those of bob's round go to bob anyway
        expect(db.interview.updateMany).toHaveBeenCalledExactlyOnceWith({ where: { id: 10, reminderBatch: 'b1' }, data: { reminderBatch: null, oldReminders: { push: 'b1' } } });
        expect(db.$queryRaw).toHaveBeenCalledBefore(db.teamMember.findMany);
        expect(db.room.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { id: 1 }, data: { adminId: 'cat' } }));
        expect(db.interviewQuestion.updateMany).toHaveBeenCalledWith({ where: { teamId: 5, ownerId: 'ann' }, data: { ownerId: 'cat' } });
        // Their place as a candidate is not one that the team gave them
        expect(db.roomMember.deleteMany).toHaveBeenCalledWith({ where: { userId: 'ann', roomId: { in: [1, 2] }, role: { not: 'CANDIDATE' } } });
        for (const table of [db.roomInvite, db.teamInvite]) expect(table.deleteMany.mock.calls[0]![0].where).toMatchObject({ createdById: 'ann', usedAt: null });
    });

    it('does not give a round to its candidate', async () => {
        oneRound({}, [{ userId: 'cat', role: 'CANDIDATE' }]);
        await leave('ann');
        expect(heir()).toBe('bob');
    });

    it('does not give it to someone who is the candidate in another round of the same page', async () => {
        oneRound({ candidate: { email: null, interviews: [{ room: { members: [] } }, { room: { members: [{ userId: 'cat' }] } }] } });
        await leave('ann');
        expect(heir()).toBe('bob');
    });

    it.each([
        ['the round', { candidateEmail: 'Cat@x.test' }], ['their page', { candidate: { email: 'cat@x.test', interviews: [] } }]
    ])('does not give it to someone who is booked by the address of %s, and first asks whose that is', async (_, interview) => {
        oneRound(interview);
        const error = await leave('ann').catch(e => e);
        expect(error).toBeInstanceOf(UnknownAddressError);
        expect(error.emails).toEqual(['cat@x.test']);
        expect([db.room.update, db.teamMember.delete, db.teamMember.update].flatMap(f => f.mock.calls)).toEqual([]);
        await leave('ann', { usersByEmail: new Map([['cat@x.test', ['cat']]]) });
        expect(heir()).toBe('bob');
    });

    it('does not ask about rounds of others, and takes any admin when nobody has the address', async () => {
        oneRound({ candidateEmail: 'dan@x.test' });
        await leave('bob');
        await leave('ann', { usersByEmail: new Map([['dan@x.test', []]]) });
        expect(heir()).toBe('cat');
    });

    it('refuses when only the candidate could take a round, unless the account is deleted', async () => {
        members = members.filter(m => m.userId !== 'bob');
        oneRound({}, [{ userId: 'cat', role: 'CANDIDATE' }]);
        await expect(leave('ann')).rejects.toEqual(refused('no-heir'));
        await expect(leave('ann', { by: 'cat' })).rejects.toEqual(refused('no-heir'));
        await leave('ann', { accountDeleted: true });
        expect(db.room.update).not.toHaveBeenCalled();
        expect(db.interview.update).toHaveBeenCalledWith(expect.objectContaining({ where: { roomId: 1 }, data: { teamId: null, candidateId: null } }));
    });

    it('asks again, after the lock, whether whoever does it is still an admin', async () => {
        await expect(leave('ann', { by: 'bob' })).rejects.toEqual(refused('not-admin'));
        await expect(leave('ann', { by: 'eve' })).rejects.toEqual(refused('not-admin'));
        await expect(changeTeamRole(db as never, 5, 'bob', 'ADMIN', 'bob')).rejects.toEqual(refused('not-admin'));
        expect(db.teamMember.update).not.toHaveBeenCalled();
        expect(await changeTeamRole(db as never, 5, 'bob', 'ADMIN', 'ann')).toBe(true);
    });

    it('needs an admin afterwards, unless the account is deleted', async () => {
        members = members.filter(m => m.userId !== 'cat');
        await expect(leave('ann')).rejects.toEqual(refused('last-admin'));
        expect(db.teamMember.delete).not.toHaveBeenCalled();
        await expect(changeTeamRole(db as never, 5, 'ann', 'MEMBER', 'ann')).rejects.toEqual(refused('last-admin'));
        await leave('ann', { accountDeleted: true });
        expect(db.teamMember.update.mock.calls[0]![0]).toMatchObject({ where: { teamId_userId: { userId: 'bob' } }, data: { role: 'ADMIN' } });
    });

    it('ends the team with its last person, who has to know it', async () => {
        await expect(leave('ann', { deleteTeam: true })).rejects.toEqual(refused('not-alone'));
        members = [{ userId: 'ann', role: 'ADMIN' }];
        await expect(leave('ann')).rejects.toEqual(refused('alone'));
        expect(db.team.delete).not.toHaveBeenCalled();
        for (const how of [{ deleteTeam: true }, { accountDeleted: true }]) expect(await leave('ann', how)).toEqual({ teamDeleted: true, roomIds: [], reminderIds: [] });
        expect(db.room.update).not.toHaveBeenCalled();
    });

    it('does nothing for a stranger', async () => {
        expect(await leave('eve')).toBeNull();
        expect(db.teamMember.delete).not.toHaveBeenCalled();
    });
});
