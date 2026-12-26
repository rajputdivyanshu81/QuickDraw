import { Router } from 'express';
import type { Request } from 'express';
import { CandidateSchema, CandidateStatusSchema, type CandidatePage, type TeamCandidate, type TeamRound } from '@repo/common/team';
import { prismaClient, type Prisma } from '@repo/db/client';
import { lockTeam, resultsFor, teamRole } from '@repo/db/team-access';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { averageScore, pickScores } from './scores.js';
import { enterTeam, type InTeam } from './teams.js';
import { verifiedEmails } from './verified-emails.js';

const MAX_CANDIDATES = 2000;
const NOT_FOUND = 'Candidate not found';
const SAME_EMAIL = 'Your team already has a candidate with this email address';
const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;
const sameEmail = (e: unknown): never => {
    if (errorCode(e) === 'P2002') throw new HttpError(409, SAME_EMAIL);
    throw e;
};

const listFields = { id: true, name: true, email: true, position: true, status: true, _count: { select: { interviews: true } } } as const;
type ListRow = Prisma.CandidateGetPayload<{ select: typeof listFields }>;
const listView = ({ _count, ...row }: ListRow): TeamCandidate => ({ ...row, rounds: _count.interviews });

/**
 * Leaves out the page about the person who asks: someone in the team can apply for another job there. Known by
 * the rooms where they are the candidate, and by their confirmed addresses.
 */
async function notAbout(userId: string): Promise<Prisma.CandidateWhereInput> {
    const emails = await verifiedEmails(userId);
    if (!emails) throw new HttpError(502, 'The login service did not answer. Try again in a moment.');
    return {
        // Without the first part, a candidate without an address would be left out: in SQL, NOT of an empty value is not true
        OR: [{ email: null }, { email: { notIn: emails } }],
        interviews: { none: { room: { members: { some: { userId, role: 'CANDIDATE' } } } } }
    };
}

async function enterCandidate(req: Request, needsAdmin = false): Promise<InTeam & { id: number }> {
    const inside = await enterTeam(req, needsAdmin);
    const id = rowId(req.params.candidateId as string, NOT_FOUND);
    const found = await prismaClient.candidate.count({ where: { AND: [{ id, teamId: inside.teamId }, await notAbout(inside.userId)] } });
    if (!found) throw new HttpError(404, NOT_FOUND);
    return { ...inside, id };
}

async function loadPage({ userId, role, teamId, id }: InTeam & { id: number }): Promise<CandidatePage> {
    const row = await prismaClient.candidate.findFirst({
        where: { id, teamId },
        select: {
            ...listFields, notes: true, decidedAt: true, decidedBy: { select: { name: true } },
            interviews: {
                // A round that was handed over with the candidate always has the same team
                where: { teamId }, orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
                select: {
                    roomId: true, title: true, createdAt: true, startsAt: true, startedAt: true, endedAt: true, cancelledAt: true,
                    room: { select: { adminId: true, admin: { select: { name: true } }, members: { select: { userId: true, role: true, user: { select: { name: true } } } } } },
                    reviews: { orderBy: { id: 'asc' }, select: { author: true, authorId: true, scores: true, summary: true, user: { select: { name: true } } } }
                }
            }
        }
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const { interviews, notes, decidedAt, decidedBy, ...candidate } = row;
    return {
        candidate: { ...listView(candidate), notes, decidedAt: decidedAt?.toISOString() ?? null, decidedByName: decidedBy?.name ?? null },
        isAdmin: role === 'ADMIN',
        rounds: interviews.map(({ room, reviews, roomId, ...round }) => {
            const results = resultsFor({ userId, role, isCandidate: false }, {
                adminId: room.adminId, members: room.members, scoredBy: reviews.filter(r => r.author === 'HUMAN').map(r => r.authorId)
            });
            const team = room.members.filter(m => m.role === 'OWNER' || m.role === 'INTERVIEWER');
            const isInside = room.adminId === userId || team.some(m => m.userId === userId);
            return {
                roomId: isInside ? roomId : null,
                title: round.title,
                createdAt: round.createdAt.toISOString(),
                startsAt: round.startsAt?.toISOString() ?? null,
                startedAt: round.startedAt?.toISOString() ?? null,
                endedAt: round.endedAt?.toISOString() ?? null,
                cancelledAt: round.cancelledAt?.toISOString() ?? null,
                interviewers: [...new Map([[room.adminId, room.admin.name], ...team.map(m => [m.userId, m.user.name] as const)]).values()],
                results,
                // Not even how many there are, before someone has their own opinion
                reviews: results !== 'all' ? [] : reviews.map(r => ({
                    authorName: r.author === 'AI' ? null : r.user?.name ?? null,
                    isAi: r.author === 'AI',
                    scores: pickScores(r.author, r.scores),
                    average: r.author === 'AI' ? null : averageScore(r.scores),
                    summary: r.summary
                }))
            };
        })
    };
}

/**
 * Checks a new round for a team while nobody can leave it, and says who else is in the room and which address
 * is invited. Before the transaction ask `checkInterviewers`, which needs the login service.
 */
export async function prepareRound(tx: Prisma.TransactionClient, userId: string, { teamId, candidateId, interviewerIds }: TeamRound) {
    await lockTeam(tx, teamId);
    const everyone = [...new Set([userId, ...interviewerIds])];
    if (!await teamRole(tx, userId, teamId)) throw new HttpError(404, 'Team not found');
    if (await tx.teamMember.count({ where: { teamId, userId: { in: everyone } } }) !== everyone.length) {
        throw new HttpError(409, 'One of the interviewers is not in the team any more. Reload the page.');
    }
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, teamId }, select: { email: true } });
    if (!candidate) throw new HttpError(404, NOT_FOUND);
    return { candidateEmail: candidate.email, interviewers: everyone.filter(id => id !== userId) };
}

/** Nobody interviews themselves, or prepares a round about themselves. */
export async function checkInterviewers(userId: string, { teamId, candidateId, interviewerIds }: TeamRound): Promise<void> {
    // First, so that somebody from outside learns nothing about the candidates
    if (!await teamRole(prismaClient, userId, teamId)) throw new HttpError(404, 'Team not found');
    for (const id of new Set([userId, ...interviewerIds])) {
        const isOther = await prismaClient.candidate.count({ where: { AND: [{ id: candidateId, teamId }, await notAbout(id)] } });
        if (isOther) continue;
        if (id === userId) throw new HttpError(404, NOT_FOUND);
        throw new HttpError(409, 'One of the interviewers cannot interview this candidate. Choose someone else.');
    }
}

/** Under /teams/:teamId/candidates. Nothing here is ever sent to the candidate. */
export function createCandidatesRouter(): Router {
    const router = Router({ mergeParams: true });

    router.get('/', handle(async (req): Promise<{ candidates: TeamCandidate[] }> => {
        const { teamId, userId } = await enterTeam(req);
        const rows = await prismaClient.candidate.findMany({
            where: { AND: [{ teamId }, await notAbout(userId)] }, orderBy: { id: 'desc' }, take: MAX_CANDIDATES, select: listFields
        });
        return { candidates: rows.map(listView) };
    }));

    router.post('/', handle(async (req, res) => {
        const { teamId } = await enterTeam(req);
        const data = parse(CandidateSchema, req.body);
        if (await prismaClient.candidate.count({ where: { teamId } }) >= MAX_CANDIDATES) throw new HttpError(409, `A team can have ${MAX_CANDIDATES} candidates`);
        const row = await prismaClient.candidate.create({ data: { ...data, teamId }, select: listFields }).catch(sameEmail);
        res.status(201);
        return { candidate: listView(row) };
    }));

    router.get('/:candidateId', handle(async req => loadPage(await enterCandidate(req))));

    router.put('/:candidateId', handle(async req => {
        const inside = await enterCandidate(req);
        const data = parse(CandidateSchema, req.body);
        const { id, teamId } = inside;
        await prismaClient.$transaction(async tx => {
            // A round that is planned at this moment waits, and then takes the new address
            await lockTeam(tx, teamId);
            const now = await tx.candidate.findFirst({ where: { id, teamId }, select: { email: true } });
            if (!now) throw new HttpError(404, NOT_FOUND);
            // That address is in an invitation. The plan of the round changes both, and takes the old link back.
            if (now.email !== data.email && await tx.interview.count({ where: { candidateId: id, startedAt: null, cancelledAt: null, endedAt: null } })) {
                throw new HttpError(409, 'A round with this candidate is planned. Change the email address in the plan of that round.');
            }
            await tx.candidate.update({ where: { id }, data, select: { id: true } });
        }).catch(sameEmail);
        return loadPage(inside);
    }));

    router.put('/:candidateId/status', handle(async req => {
        const inside = await enterCandidate(req, true);
        const { status } = parse(CandidateStatusSchema, req.body);
        await prismaClient.candidate.updateMany({
            where: { id: inside.id, teamId: inside.teamId, status: { not: status } }, data: { status, decidedById: inside.userId, decidedAt: new Date() }
        });
        return loadPage(inside);
    }));

    /** With the notes and the decision. The rounds stay with whoever is in them. */
    router.delete('/:candidateId', handle(async req => {
        const { id, teamId } = await enterCandidate(req, true);
        await prismaClient.candidate.deleteMany({ where: { id, teamId } });
        return { success: true };
    }));

    return router;
}
