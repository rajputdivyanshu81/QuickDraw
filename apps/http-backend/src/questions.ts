import { Router } from 'express';
import { QuestionDraftSchema, missingFrom } from '@repo/common/interview';
import { prismaClient } from '@repo/db/client';
import { holdAccount } from '@repo/db/user-sync';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';

const MAX_QUESTIONS = 200;
const NOT_FOUND = 'Question not found';

const fields = { id: true, content: true, updatedAt: true } as const;

function view(row: { id: number; content: unknown; updatedAt: Date }) {
    const parsed = QuestionDraftSchema.safeParse(row.content);
    const question = parsed.success ? parsed.data : QuestionDraftSchema.parse({});
    return { id: row.id, updatedAt: row.updatedAt, question, missing: missingFrom(question) };
}

/** A finished question of this person, ready to be copied into an interview. */
export async function loadReadyQuestion(ownerId: string, id: number) {
    const row = await prismaClient.interviewQuestion.findFirst({ where: { id, ownerId }, select: fields });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const { question, missing } = view(row);
    if (missing.length) throw new HttpError(409, `This question is still a draft. It needs ${missing.join(' and ')}.`);
    return question;
}

/** Questions people write for their own interviews. Everything is limited to the person asking. */
export function createQuestionsRouter(): Router {
    const router = Router();
    router.use(middleware);

    router.get('/', handle(async req => {
        const rows = await prismaClient.interviewQuestion.findMany({
            where: { ownerId: userIdOf(req) }, orderBy: { updatedAt: 'desc' }, take: MAX_QUESTIONS, select: fields
        });
        return { questions: rows.map(view) };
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
        return view(row);
    }));

    router.put('/:id', handle(async req => {
        const id = rowId(req.params.id as string, NOT_FOUND);
        const content = parse(QuestionDraftSchema, req.body);
        const where = { id, ownerId: userIdOf(req) };
        const { count } = await prismaClient.interviewQuestion.updateMany({ where, data: { content } });
        const row = count && await prismaClient.interviewQuestion.findFirst({ where, select: fields });
        if (!row) throw new HttpError(404, NOT_FOUND);
        return view(row);
    }));

    router.delete('/:id', handle(async req => {
        const id = rowId(req.params.id as string, NOT_FOUND);
        const { count } = await prismaClient.interviewQuestion.deleteMany({ where: { id, ownerId: userIdOf(req) } });
        if (count === 0) throw new HttpError(404, NOT_FOUND);
        return { success: true };
    }));

    return router;
}
