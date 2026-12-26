import { Router } from 'express';
import { QuestionDraftSchema, missingFrom } from '@repo/common/interview';
import { ShareQuestionSchema } from '@repo/common/team';
import { prismaClient } from '@repo/db/client';
import { lockTeam, teamRole } from '@repo/db/team-access';
import { holdAccount } from '@repo/db/user-sync';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';

const MAX_QUESTIONS = 200;
/** Written into every list of its people, without leaving any out */
const MAX_TEAM_QUESTIONS = 200;
const NOT_FOUND = 'Question not found';

const fields = {
    id: true, content: true, updatedAt: true, ownerId: true, teamId: true,
    owner: { select: { name: true } }, team: { select: { name: true, members: { select: { userId: true, role: true } } } }
} as const;
interface Row {
    id: number; content: unknown; updatedAt: Date; ownerId: string; teamId: number | null;
    owner?: { name: string }; team?: { name: string; members: { userId: string; role: string }[] } | null;
}

/** Their own ones without a team, and all of the teams they are in. Someone who left a team wrote nothing there any more. */
const mayUse = (userId: string) => ({ OR: [{ ownerId: userId, teamId: null }, { team: { members: { some: { userId } } } }] });
/** Of a team: whoever wrote it, and the admins */
const mayChange = (userId: string) => ({
    OR: [
        { ownerId: userId, teamId: null },
        { ownerId: userId, team: { members: { some: { userId } } } },
        { team: { members: { some: { userId, role: 'ADMIN' as const } } } }
    ]
});

function read(row: { content: unknown }) {
    const parsed = QuestionDraftSchema.safeParse(row.content);
    const question = parsed.success ? parsed.data : QuestionDraftSchema.parse({});
    return { question, missing: missingFrom(question) };
}

const view = (userId: string) => (row: Row) => ({
    id: row.id, updatedAt: row.updatedAt, ...read(row),
    teamId: row.teamId ?? null,
    teamName: row.team?.name ?? null,
    writtenBy: row.teamId ? row.owner?.name ?? null : null,
    isMine: row.ownerId === userId,
    canEdit: row.ownerId === userId || !!row.team?.members.some(m => m.userId === userId && m.role === 'ADMIN')
});

/** A finished question of this person or one of their teams, ready to be copied into an interview. */
export async function loadReadyQuestion(userId: string, id: number) {
    const row = await prismaClient.interviewQuestion.findFirst({ where: { id, ...mayUse(userId) }, select: { content: true } });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const { question, missing } = read(row);
    if (missing.length) throw new HttpError(409, `This question is still a draft. It needs ${missing.join(' and ')}.`);
    return question;
}

/** Questions people write for interviews: their own, and those they share with a team. */
export function createQuestionsRouter(): Router {
    const router = Router();
    router.use(middleware);

    router.get('/', handle(async req => {
        const rows = await prismaClient.interviewQuestion.findMany({
            where: mayUse(userIdOf(req)), orderBy: { updatedAt: 'desc' }, select: fields
        });
        return { questions: rows.map(view(userIdOf(req))) };
    }));

    router.post('/', handle(async (req, res) => {
        const ownerId = userIdOf(req);
        const content = parse(QuestionDraftSchema, req.body);
        if (await prismaClient.interviewQuestion.count({ where: { ownerId } }) >= MAX_QUESTIONS) {
            throw new HttpError(409, `You can keep ${MAX_QUESTIONS} questions. Delete one first.`);
        }
        const row = await prismaClient.$transaction(async tx => {
            await holdAccount(tx, ownerId);
            return tx.interviewQuestion.create({ data: { ownerId, content }, select: fields });
        });
        res.status(201);
        return view(ownerId)(row);
    }));

    router.put('/:id', handle(async req => {
        const id = rowId(req.params.id as string, NOT_FOUND);
        const content = parse(QuestionDraftSchema, req.body);
        const where = { id, ...mayChange(userIdOf(req)) };
        const { count } = await prismaClient.interviewQuestion.updateMany({ where, data: { content } });
        const row = count && await prismaClient.interviewQuestion.findFirst({ where, select: fields });
        if (!row) throw new HttpError(404, NOT_FOUND);
        return view(userIdOf(req))(row);
    }));

    /** Shares a question with a team, or takes it back. Only the writer can, because it is theirs afterwards. */
    router.put('/:id/team', handle(async req => {
        const id = rowId(req.params.id as string, NOT_FOUND), userId = userIdOf(req);
        const { teamId } = parse(ShareQuestionSchema, req.body);
        const row = await prismaClient.$transaction(async tx => {
            if (teamId !== null) {
                // Whoever leaves the team at this moment waits, and then this question is handed over too
                await lockTeam(tx, teamId);
                if (!await teamRole(tx, userId, teamId)) throw new HttpError(404, 'Team not found');
                if (await tx.interviewQuestion.count({ where: { teamId, id: { not: id } } }) >= MAX_TEAM_QUESTIONS) {
                    throw new HttpError(409, `A team can have ${MAX_TEAM_QUESTIONS} questions. Delete one first.`);
                }
            }
            const where = { id, ownerId: userId, OR: mayUse(userId).OR };
            const { count } = await tx.interviewQuestion.updateMany({ where, data: { teamId } });
            return count ? tx.interviewQuestion.findUnique({ where: { id }, select: fields }) : null;
        });
        if (!row) throw new HttpError(404, NOT_FOUND);
        return view(userId)(row);
    }));

    router.delete('/:id', handle(async req => {
        const id = rowId(req.params.id as string, NOT_FOUND);
        const { count } = await prismaClient.interviewQuestion.deleteMany({ where: { id, ...mayChange(userIdOf(req)) } });
        if (count === 0) throw new HttpError(404, NOT_FOUND);
        return { success: true };
    }));

    return router;
}
