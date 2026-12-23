import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess } from '@repo/db/access';
import { middleware } from './middleware.js';
import { requireAiSettings } from './ai-provider.js';
import { sendAiError } from './ai-routes.js';
import { MAX_CODE_CHARS, MAX_DIAGRAM_CHARS, reviewWork, ReviewError } from './review.js';

const BodySchema = z.object({
    diagram: z.string().max(MAX_DIAGRAM_CHARS).default(''),
    code: z.string().max(MAX_CODE_CHARS).default('')
});

const userIdOf = (req: Request) => (req as Request & { userId: string }).userId;

/** Room notes are stored as HTML. The AI only needs the words. */
export function notesToText(html: string): string {
    return html
        .slice(0, 200_000)
        .replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
        .replace(/<[^<>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
        .replace(/[^\S\n]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

/** `getAnswerNotes` returns private interviewer notes for a problem. They are sent to the AI, never to the browser. */
export function createReviewRouter(getAnswerNotes: (problemId: string) => string | undefined = () => undefined): Router {
    const router: Router = Router();

    const limiter = rateLimit({
        windowMs: 10 * 60 * 1000,
        limit: 5,
        keyGenerator: req => userIdOf(req as Request),
        message: { message: 'Too many review requests, please try again later' },
        standardHeaders: 'draft-7',
        legacyHeaders: false
    });

    // Runs only when someone asks for it. The voice AI being off does not matter here.
    router.post('/interviews/:roomId/review', middleware, limiter, async (req: Request, res: Response) => {
        try {
            const access = await getRoomAccess(prismaClient, userIdOf(req), req.params.roomId as string);
            if (access.status === 'missing') {
                res.status(404).json({ message: 'Room not found' });
                return;
            }
            if (access.status === 'denied') {
                res.status(403).json({ message: 'You do not have access to this room' });
                return;
            }

            const room = await prismaClient.room.findUnique({
                where: { id: access.roomId },
                select: { track: true, problemId: true, visibility: true, document: true }
            });
            if (!room) {
                res.status(404).json({ message: 'Room not found' });
                return;
            }
            const mayReview = access.role === 'OWNER' || (room.visibility === 'PRIVATE' && access.role === 'INTERVIEWER');
            if (!mayReview) {
                res.status(403).json({ message: 'Only the interviewer can ask for a review' });
                return;
            }
            if (room.track !== 'LLD') {
                res.status(400).json({ message: 'AI reviews are only for low-level design rooms' });
                return;
            }

            const body = BodySchema.safeParse(req.body);
            if (!body.success) {
                res.status(400).json({ message: 'Send the diagram and code as text, within the size limits' });
                return;
            }
            if (!body.data.diagram.trim() && !body.data.code.trim()) {
                res.status(400).json({ message: 'Draw a class or write some code first' });
                return;
            }
            const review = await reviewWork(
                requireAiSettings(req.body.ai),
                { ...body.data, notes: notesToText(room.document ?? '') },
                room.problemId,
                room.problemId ? getAnswerNotes(room.problemId) : undefined
            );

            // Solo rooms have no Interview row until their first review.
            const interview = await prismaClient.interview.upsert({
                where: { roomId: access.roomId },
                update: {},
                create: { roomId: access.roomId },
                select: { id: true }
            });
            const saved = await prismaClient.interviewReview.create({
                data: {
                    interviewId: interview.id,
                    author: 'AI',
                    scores: { ...review.scores },
                    summary: review.summary,
                    shared: false
                },
                select: { id: true, author: true, scores: true, summary: true, shared: true, createdAt: true }
            });
            res.status(201).json({ review: saved });
        } catch (e) {
            if (sendAiError(res, e)) return;
            if (e instanceof ReviewError) {
                console.error('AI review failed:', e.message);
                res.status(502).json({ message: 'The AI could not write a review this time. Please try again.' });
                return;
            }
            console.error('Review route error:', e);
            res.status(500).json({ message: 'Failed to create the review' });
        }
    });

    return router;
}
