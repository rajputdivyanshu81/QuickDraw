import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { middleware } from './middleware.js';
import { AiProviderError, askAi, requireAiSettings } from './ai-provider.js';

const CHAT_TIMEOUT_MS = 60_000;
const MAX_CHAT_MESSAGES = 20;

// No 'system' role: only the server may give the assistant its rules.
const ChatSchema = z.object({
    messages: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(20_000)
    })).min(1).max(MAX_CHAT_MESSAGES)
});

const ASSISTANT_RULES = `You are the QuickDraw Workspace Assistant, an AI helper embedded inside the QuickDraw collaborative whiteboard and QuickDraft document editor workspace application.

Your scope is STRICTLY LIMITED to helping users with topics directly related to this application:
1. QuickDraw Whiteboard & Canvas (drawing shapes like rectangles, circles, pencils, lines, arrows, erasing, color palettes, laser pointers, zoom, panning).
2. QuickDraft Document Editor (writing notes, document block/inline formatting, titles, syncing).
3. Workspace Collaboration (real-time rooms, video calls, room text chat).
4. PPT Slide Generation (capturing whiteboard elements, building slides, presentations).
5. Brainstorming, structuring documentation, sketching layouts, and collaborating inside this workspace.

GUARDRAILS:
- You must ONLY assist with questions, writing, brainstorming, and tasks directly relevant to this collaborative workspace.
- If the user asks about unrelated topics (e.g., cooking recipes, general history, math solver, non-workspace coding, trivia, unrelated science, travel, general essays, etc.), you must politely but firmly decline to answer, explaining that you are a specialized assistant dedicated only to this collaborative workspace.`;

/** Answers an AI failure. Returns false if the error is something else. Never logs or returns the key. */
export function sendAiError(res: Response, e: unknown): boolean {
    if (!(e instanceof AiProviderError)) return false;
    console.error('AI request failed:', e.code);
    res.status(e.status).json({ message: e.message, code: e.code });
    return true;
}

const perUser = (limit: number) => rateLimit({
    windowMs: 60 * 1000,
    limit,
    keyGenerator: req => (req as Request & { userId: string }).userId,
    message: { message: 'Too many AI requests. Wait a minute and try again.' },
    standardHeaders: 'draft-7',
    legacyHeaders: false
});

export function createAiRouter(): Router {
    const router: Router = Router();

    const handle = (work: (req: Request) => Promise<object>) => async (req: Request, res: Response) => {
        try {
            res.json(await work(req));
        } catch (e) {
            if (sendAiError(res, e)) return;
            // The error itself could hold the request, and so the key
            console.error('AI route error:', e instanceof Error ? e.name : typeof e);
            res.status(500).json({ message: 'Something went wrong. Please try again.' });
        }
    };

    router.post('/ai-chat', middleware, perUser(20), async (req, res) => {
        const body = ChatSchema.safeParse(req.body);
        if (!body.success) {
            res.status(400).json({ message: 'Send between 1 and 20 messages of text' });
            return;
        }
        await handle(async () => {
            // Claude refuses a conversation that opens with the assistant
            const { messages } = body.data;
            const start = messages.findIndex(m => m.role === 'user');
            if (start === -1) throw new AiProviderError('AI_FAILED', 'Ask a question first.');
            const content = await askAi(
                requireAiSettings(req.body.ai),
                [{ role: 'system', content: ASSISTANT_RULES }, ...messages.slice(start)],
                CHAT_TIMEOUT_MS
            );
            if (!content.trim()) throw new AiProviderError('AI_FAILED', 'The AI sent an empty answer. Please try again.', 502);
            return { content };
        })(req, res);
    });

    // A real, tiny request, because that also proves the model works and the account has credit.
    router.post('/ai/check', middleware, perUser(10), handle(async req => {
        await askAi(requireAiSettings(req.body?.ai), [{ role: 'user', content: 'Reply with the word OK.' }], CHAT_TIMEOUT_MS);
        return { ok: true };
    }));

    return router;
}
