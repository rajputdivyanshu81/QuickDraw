import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
    AcceptInviteSchema, AiRatingSchema, AiScoresSchema, AiToggleSchema, CreateInterviewSchema, CreateInviteSchema,
    InterviewNoteSchema, ListInterviewsSchema, RevealHintSchema, ScorecardSchema, ScoresSchema,
    ShareReviewSchema
} from '@repo/common/interview';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess, parseRoomKey } from '@repo/db/access';
import type { RoomAccessRole } from '@repo/db/access';
import { candidatePhase, canControlInterview, interviewMode, workLocksAt } from '@repo/db/interview-access';
import { getLldAnswer, getRevealedFollowUps } from './lld-answers.js';
import { middleware } from './middleware.js';

interface InterviewsRouterOptions {
    /** Called each time the AI is switched off. Remove it from the live call here. */
    onAiDisabled?: (roomId: number) => void | Promise<void>;
}

const PAGE_SIZE = 50;

class HttpError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** Express 4 ignores rejected promises. Only HttpError messages reach the caller. */
const handle = (fn: Handler) => async (req: Request, res: Response, _next: NextFunction) => {
    try {
        res.json(await fn(req, res));
    } catch (e) {
        if (e instanceof HttpError) {
            res.status(e.status).json({ message: e.message });
            return;
        }
        console.error('Interview request failed:', e);
        res.status(500).json({ message: 'Something went wrong' });
    }
};

const userIdOf = (req: Request) => (req as Request & { userId: string }).userId;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;

function parse<T>(
    schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
    input: unknown
): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, 'Incorrect inputs');
    return result.data;
}

const interviewFields = {
    id: true, roomId: true, stage: true, stageEndsAt: true, startedAt: true, endedAt: true,
    aiEnabled: true, revealedHints: true, createdAt: true,
    room: { select: { track: true, problemId: true, visibility: true } }
} as const;

function findInterview(roomId: number) {
    return prismaClient.interview.findUnique({ where: { roomId }, select: interviewFields });
}
type InterviewRow = NonNullable<Awaited<ReturnType<typeof findInterview>>>;

interface Viewer {
    userId: string;
    roomId: number;
    role: RoomAccessRole;
    mode: 'company' | 'solo';
    interview: InterviewRow;
}

async function enter(req: Request): Promise<Viewer> {
    const userId = userIdOf(req);
    const roomKey = req.params.roomId as string;
    const parsed = parseRoomKey(roomKey);
    // Both at once to save a round trip. Nothing is returned until access is confirmed.
    const [access, byId] = await Promise.all([
        getRoomAccess(prismaClient, userId, roomKey),
        parsed && 'id' in parsed ? findInterview(parsed.id) : null
    ]);
    if (access.status === 'missing') throw new HttpError(404, 'Interview not found');
    if (access.status === 'denied') throw new HttpError(403, 'You do not have access to this interview');

    const interview = parsed && 'id' in parsed ? byId : await findInterview(access.roomId);
    if (!interview) throw new HttpError(404, 'Interview not found');
    return {
        userId, roomId: access.roomId, role: access.role, interview,
        mode: interviewMode(interview.room.visibility)
    };
}

async function enterAsController(req: Request): Promise<Viewer> {
    const viewer = await enter(req);
    if (!canControlInterview(viewer.role)) throw new HttpError(403, 'Only an interviewer can do this');
    return viewer;
}

async function enterAsCompanyInterviewer(req: Request): Promise<Viewer> {
    const viewer = await enterAsController(req);
    if (viewer.mode !== 'company') throw new HttpError(409, 'Solo practice does not have this');
    return viewer;
}

/** Only LLD problems have follow-ups. The text of ones not yet revealed stays here. */
function followUpsOf({ room: { track, problemId } }: InterviewRow, revealed: number) {
    const id = track === 'LLD' && problemId ? problemId : '';
    return {
        followUps: getRevealedFollowUps(id, revealed),
        followUpCount: getLldAnswer(id)?.followUps.length ?? 0
    };
}

/** Safe for everyone who may enter the room, including candidates and guests. */
function publicView(interview: InterviewRow, role: RoomAccessRole) {
    // An invite is often opened days early. Nothing about the problem goes out before the start.
    const secret = candidatePhase(role, interview) === 'waiting';
    return {
        roomId: interview.roomId,
        mode: interviewMode(interview.room.visibility),
        role,
        track: interview.room.track,
        problemId: secret ? null : interview.room.problemId,
        stage: interview.stage,
        stageEndsAt: interview.stageEndsAt,
        startedAt: interview.startedAt,
        endedAt: interview.endedAt,
        workLocksAt: workLocksAt(interview),
        aiEnabled: interview.aiEnabled,
        revealedHints: interview.revealedHints,
        ...(secret ? { followUps: [], followUpCount: 0 } : followUpsOf(interview, interview.revealedHints)),
        createdAt: interview.createdAt
    };
}

/** Which reviews this viewer may read. null means none. */
function readableReviews({ role, mode }: Viewer) {
    if (role === 'CANDIDATE') return { shared: true };
    if (!canControlInterview(role)) return null;
    // In solo practice the owner is the person being reviewed.
    return mode === 'solo' ? { author: 'AI' as const } : {};
}

async function loadReviews(viewer: Viewer) {
    const filter = readableReviews(viewer);
    if (!filter) return [];

    const rows = await prismaClient.interviewReview.findMany({
        where: { interviewId: viewer.interview.id, ...filter },
        orderBy: { id: 'asc' },
        select: {
            id: true, author: true, authorId: true, scores: true, summary: true, shared: true,
            createdAt: true, user: { select: { name: true } }
        }
    });
    return rows.map(row => {
        const review = {
            id: row.id,
            author: row.author,
            scores: pickScores(row.author, row.scores),
            summary: row.summary,
            createdAt: row.createdAt
        };
        if (viewer.role === 'CANDIDATE') return review;
        return { ...review, shared: row.shared, authorId: row.authorId, authorName: row.user?.name ?? null };
    });
}

/** `scores` is free-form JSON in the database, so copy out only known rubric items. */
function pickScores(author: 'HUMAN' | 'AI', scores: unknown): Record<string, unknown> {
    const source = (scores ?? {}) as Record<string, unknown>;
    const { shape } = author === 'AI' ? AiScoresSchema : ScoresSchema;
    return Object.fromEntries(
        Object.keys(shape).flatMap((key): [string, unknown][] => {
            const value = source[key];
            if (author === 'AI') {
                // null means there was no code to assess
                const rating = AiRatingSchema.nullable().safeParse(value);
                return rating.success ? [[key, rating.data]] : [];
            }
            return typeof value === 'number' ? [[key, value]] : [];
        })
    );
}

async function loadNotes(viewer: Viewer) {
    const rows = await prismaClient.interviewNote.findMany({
        where: { interviewId: viewer.interview.id },
        orderBy: { id: 'asc' },
        select: { authorId: true, body: true, updatedAt: true, author: { select: { name: true } } }
    });
    return rows.map(row => ({
        authorId: row.authorId, authorName: row.author.name, body: row.body, updatedAt: row.updatedAt
    }));
}

async function loadMembers(roomId: number) {
    const rows = await prismaClient.roomMember.findMany({
        where: { roomId },
        orderBy: { createdAt: 'asc' },
        select: { userId: true, role: true, user: { select: { name: true } } }
    });
    return rows.map(row => ({ userId: row.userId, name: row.user.name, role: row.role }));
}

async function acceptInvite(userId: string, token: string) {
    const invite = await prismaClient.roomInvite.findUnique({
        where: { tokenHash: hashToken(token) },
        select: { id: true, roomId: true, role: true }
    });
    // Unknown, revoked, expired and used links all look the same from outside.
    const invalid = new HttpError(410, 'This invite link is not valid. It may have expired or been used.');
    if (!invite) throw invalid;

    // A member keeps the role they have and the link stays unused. That covers an
    // owner checking their own link and a second click on one that already worked.
    const existingRole = async () => {
        const access = await getRoomAccess(prismaClient, userId, String(invite.roomId));
        if (access.status !== 'ok' || access.role === 'GUEST') return null;
        // Moving to interviewer would show a candidate the notes written about them.
        if (access.role === 'CANDIDATE' && invite.role === 'INTERVIEWER') {
            throw new HttpError(409, 'You already joined this interview as the candidate');
        }
        return { roomId: invite.roomId, role: access.role, joined: false };
    };

    const before = await existingRole();
    if (before) return before;

    try {
        return await prismaClient.$transaction(async tx => {
            const now = new Date();
            const claimed = await tx.roomInvite.updateMany({
                where: { id: invite.id, usedAt: null, expiresAt: { gt: now } },
                data: { usedAt: now }
            });
            if (claimed.count !== 1) throw invalid;
            // Fails if they joined through another link meanwhile, which also undoes the claim.
            await tx.roomMember.create({ data: { roomId: invite.roomId, userId, role: invite.role } });
            return { roomId: invite.roomId, role: invite.role, joined: true };
        });
    } catch (e) {
        if (e !== invalid && errorCode(e) !== 'P2002') throw e;
        const now = await existingRole();
        if (now) return now;
        throw e;
    }
}

async function saveScorecard(
    viewer: Viewer, input: { scores: Record<string, number>; summary: string }, attempt = 1
): Promise<{ id: number; shared: boolean }> {
    const { userId, interview } = viewer;
    // Saving clears `shared`: the candidate only sees a version someone chose to share.
    const data = { scores: input.scores, summary: input.summary, shared: false };
    try {
        // The table has no unique key per author. Serializable stops two saves making two rows.
        return await prismaClient.$transaction(async tx => {
            const existing = await tx.interviewReview.findFirst({
                where: { interviewId: interview.id, author: 'HUMAN', authorId: userId },
                select: { id: true }
            });
            const select = { id: true, shared: true } as const;
            return existing
                ? tx.interviewReview.update({ where: { id: existing.id }, data, select })
                : tx.interviewReview.create({
                    data: { ...data, interviewId: interview.id, author: 'HUMAN', authorId: userId }, select
                });
        }, { isolationLevel: 'Serializable' });
    } catch (e) {
        // Postgres refused one of two saves that overlapped. Trying again is the documented fix.
        if (errorCode(e) !== 'P2034') throw e;
        if (attempt === 3) throw new HttpError(409, 'Your scorecard was not saved. Try again.');
        return saveScorecard(viewer, input, attempt + 1);
    }
}

export function createInterviewsRouter({ onAiDisabled = () => {} }: InterviewsRouterOptions = {}): Router {
    const router = Router();
    router.use(middleware);

    // Per account, because behind a proxy every user can share one IP address.
    const acceptLimiter = rateLimit({
        windowMs: 60 * 1000,
        limit: 10,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts, please try again in a minute' },
        standardHeaders: 'draft-7',
        legacyHeaders: false
    });

    router.post('/', handle(async (req, res) => {
        const input = parse(CreateInterviewSchema, req.body);
        const userId = userIdOf(req);
        // One nested write, so the room, owner and interview are saved together or not at all.
        const room = await prismaClient.room.create({
            data: {
                // Not "interview-...": the voice route strips that prefix from room names.
                slug: `${input.track.toLowerCase()}-${randomUUID()}`,
                adminId: userId,
                track: input.track,
                problemId: input.problemId,
                visibility: input.mode === 'company' ? 'PRIVATE' : 'LINK',
                members: { create: { userId, role: 'OWNER' } },
                interview: { create: { aiEnabled: input.aiEnabled } }
            },
            select: { id: true, interview: { select: interviewFields } }
        });
        res.status(201);
        return { interview: publicView(room.interview!, 'OWNER') };
    }));

    router.get('/', handle(async req => {
        const { before } = parse(ListInterviewsSchema, req.query);
        const userId = userIdOf(req);
        const rows = await prismaClient.interview.findMany({
            where: {
                ...(before ? { id: { lt: before } } : {}),
                room: { OR: [{ adminId: userId }, { members: { some: { userId } } }] }
            },
            orderBy: { id: 'desc' },
            take: PAGE_SIZE + 1,
            select: {
                ...interviewFields,
                room: {
                    select: {
                        ...interviewFields.room.select,
                        adminId: true,
                        members: { where: { userId }, select: { role: true } }
                    }
                }
            }
        });
        const page = rows.slice(0, PAGE_SIZE);
        return {
            interviews: page.map(row => publicView(
                row, row.room.adminId === userId ? 'OWNER' : row.room.members[0]?.role ?? 'GUEST'
            )),
            nextBefore: rows.length > PAGE_SIZE ? page[page.length - 1]!.id : null
        };
    }));

    // The token travels in the body so it stays out of request logs.
    router.post('/invites/accept', acceptLimiter, handle(async req => {
        const { token } = parse(AcceptInviteSchema, req.body);
        return acceptInvite(userIdOf(req), token);
    }));

    router.get('/:roomId', handle(async req => {
        const viewer = await enter(req);
        const interview = publicView(viewer.interview, viewer.role);
        // A room opens with just this, and loads the rest afterwards.
        if (req.query.only === 'interview') return { interview };
        const [reviews, members] = await Promise.all([
            loadReviews(viewer),
            canControlInterview(viewer.role) ? loadMembers(viewer.roomId) : undefined
        ]);
        return { interview, reviews, ...(members && { members }) };
    }));

    router.get('/:roomId/report', handle(async req => {
        const viewer = await enterAsController(req);
        const [members, notes, reviews] = await Promise.all([
            loadMembers(viewer.roomId), loadNotes(viewer), loadReviews(viewer)
        ]);
        return { interview: publicView(viewer.interview, viewer.role), members, notes, reviews };
    }));

    router.post('/:roomId/invites', handle(async (req, res) => {
        const viewer = await enterAsCompanyInterviewer(req);
        const input = parse(CreateInviteSchema, req.body);
        const token = randomBytes(32).toString('base64url');
        const invite = await prismaClient.roomInvite.create({
            data: {
                roomId: viewer.roomId,
                role: input.role,
                tokenHash: hashToken(token),
                expiresAt: new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000),
                createdById: viewer.userId
            },
            select: { id: true, role: true, expiresAt: true }
        });
        res.status(201);
        return { id: invite.id, role: invite.role, expiresAt: invite.expiresAt, token };
    }));

    // The answer key. In solo practice the owner is the candidate, so this is company only.
    router.get('/:roomId/guide', handle(async req => {
        const { interview: { room } } = await enterAsCompanyInterviewer(req);
        return { guide: room.track === 'LLD' && room.problemId ? getLldAnswer(room.problemId) ?? null : null };
    }));

    router.get('/:roomId/invites', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const rows = await prismaClient.roomInvite.findMany({
            where: { roomId: viewer.roomId },
            orderBy: { createdAt: 'desc' },
            select: { id: true, role: true, expiresAt: true, usedAt: true, createdAt: true }
        });
        return {
            invites: rows.map(row => ({
                id: row.id, role: row.role, expiresAt: row.expiresAt, usedAt: row.usedAt, createdAt: row.createdAt
            }))
        };
    }));

    router.delete('/:roomId/invites/:inviteId', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { count } = await prismaClient.roomInvite.deleteMany({
            where: { id: req.params.inviteId as string, roomId: viewer.roomId, usedAt: null }
        });
        if (count === 0) throw new HttpError(404, 'No unused invite with this id');
        return { success: true };
    }));

    router.get('/:roomId/notes', handle(async req => {
        return { notes: await loadNotes(await enterAsCompanyInterviewer(req)) };
    }));

    router.put('/:roomId/notes', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { body } = parse(InterviewNoteSchema, req.body);
        const key = { interviewId: viewer.interview.id, authorId: viewer.userId };
        const note = await prismaClient.interviewNote.upsert({
            where: { interviewId_authorId: key },
            update: { body },
            create: { ...key, body },
            select: { updatedAt: true }
        });
        return { updatedAt: note.updatedAt };
    }));

    router.put('/:roomId/scorecard', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const review = await saveScorecard(viewer, parse(ScorecardSchema, req.body));
        return { id: review.id, shared: review.shared };
    }));

    router.put('/:roomId/reviews/:reviewId/share', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { shared } = parse(ShareReviewSchema, req.body);
        const reviewId = Number(req.params.reviewId);
        if (!Number.isInteger(reviewId) || reviewId < 1 || reviewId > 2147483647) {
            throw new HttpError(404, 'Review not found');
        }
        const { count } = await prismaClient.interviewReview.updateMany({
            where: {
                id: reviewId,
                interviewId: viewer.interview.id,
                // An interviewer may share their own scorecard or an AI review. The owner may share any.
                ...(viewer.role === 'OWNER' ? {} : { OR: [{ author: 'AI' as const }, { authorId: viewer.userId }] })
            },
            data: { shared }
        });
        if (count === 0) throw new HttpError(404, 'No review with this id that you can share');
        return { id: reviewId, shared };
    }));

    router.post('/:roomId/hints', handle(async req => {
        const viewer = await enterAsController(req);
        const { current } = parse(RevealHintSchema, req.body);
        const next = followUpsOf(viewer.interview, current + 1);
        if (current >= next.followUpCount) throw new HttpError(409, 'There are no more follow-ups');
        const { count } = await prismaClient.interview.updateMany({
            where: { id: viewer.interview.id, revealedHints: current },
            data: { revealedHints: { increment: 1 } }
        });
        if (count === 0) throw new HttpError(409, 'Another follow-up was just revealed. Reload and try again.');
        return { revealedHints: current + 1, followUps: next.followUps };
    }));

    router.put('/:roomId/ai', handle(async req => {
        const viewer = await enterAsController(req);
        const { enabled } = parse(AiToggleSchema, req.body);
        await prismaClient.interview.update({
            where: { id: viewer.interview.id },
            data: { aiEnabled: enabled },
            select: { id: true }
        });
        if (!enabled) {
            // Runs even if it was already off, so a failed removal can be retried.
            try {
                await onAiDisabled(viewer.roomId);
            } catch (e) {
                console.error('Could not remove the AI from the call:', e);
                throw new HttpError(502, 'The AI is off but may still be in the call. Turn it off again.');
            }
        }
        return { aiEnabled: enabled };
    }));

    return router;
}
