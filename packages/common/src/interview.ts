import { z } from 'zod';

export const CreateInterviewSchema = z.object({
    mode: z.enum(['company', 'solo']),
    track: z.enum(['HLD', 'LLD']),
    problemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
    // Off unless the person creating the interview asks for it.
    aiEnabled: z.boolean().default(false)
});

export const ListInterviewsSchema = z.object({
    before: z.coerce.number().int().positive().max(2147483647).optional()
});

export const CreateInviteSchema = z.object({
    role: z.enum(['INTERVIEWER', 'CANDIDATE']),
    expiresInHours: z.number().int().min(1).max(168).default(72)
});

export const AcceptInviteSchema = z.object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
});

export const InterviewNoteSchema = z.object({
    body: z.string().max(50_000)
});

const score = z.number().int().min(1).max(4);

export const ScoresSchema = z.object({
    requirements: score,
    classDesign: score,
    relationships: score,
    solidPatterns: score,
    codeQuality: score,
    extensibility: score,
    communication: score
}).strict();

/** `citation` is copied from the candidate's own diagram or code. */
export const AiRatingSchema = z.object({ score, citation: z.string(), comment: z.string() });

/** The AI only sees text, so it may not score communication. codeQuality is null when there was no code. */
export const AiScoresSchema = z.object({
    requirements: AiRatingSchema,
    classDesign: AiRatingSchema,
    relationships: AiRatingSchema,
    solidPatterns: AiRatingSchema,
    codeQuality: AiRatingSchema.nullable(),
    extensibility: AiRatingSchema
}).strict();

const summary = z.string().trim().min(1).max(10_000);

export const ScorecardSchema = z.object({ scores: ScoresSchema, summary });
export const AiReviewSchema = z.object({ scores: AiScoresSchema, summary });

export const ShareReviewSchema = z.object({ shared: z.boolean() });

/** `current` is the count the caller sees now, so a double click reveals only one. */
export const RevealHintSchema = z.object({
    current: z.number().int().min(0).max(1000)
});

export const AiToggleSchema = z.object({ enabled: z.boolean() });
