import { z } from 'zod';

/** 0 is practice without a timer. */
export const ROUND_MINUTES = [45, 60, 90, 0] as const;
export type RoundMinutes = (typeof ROUND_MINUTES)[number];
export const DEFAULT_ROUND_MINUTES: RoundMinutes = 60;
const roundMinutes = z.custom<RoundMinutes>((value) => (ROUND_MINUTES as readonly unknown[]).includes(value));

const line = z.string().trim().max(500);
const lines = z.array(line).max(20).transform((all) => all.filter(Boolean));

/** A question someone is still writing. Everything may be empty. */
export const QuestionDraftSchema = z.object({
    title: z.string().trim().max(120).default(''),
    difficulty: z.enum(['Easy', 'Medium', 'Hard']).default('Medium'),
    description: z.string().trim().max(5000).default(''),
    requirements: lines.default([]),
    constraints: lines.default([]),
    /** The candidate sees `prompt` once it is revealed, and never `lookFor`. */
    followUps: z.array(z.object({
        prompt: z.string().trim().max(1000),
        lookFor: z.string().trim().max(1000).default('')
    })).max(10).transform((all) => all.filter((f) => f.prompt)).default([]),
    /** For interviewers only: answers to likely questions, or what a good design looks like. */
    notes: z.string().trim().max(20_000).default('')
});
export type Question = z.infer<typeof QuestionDraftSchema>;

/** What a question still needs before it can be used. Empty when it is ready. */
export function missingFrom({ title, description, requirements }: Pick<Question, 'title' | 'description' | 'requirements'>): string[] {
    return [
        ...(title.trim() ? [] : ['a title']),
        ...(description.trim() ? [] : ['a description']),
        ...(requirements.some((r) => r.trim()) ? [] : ['at least one requirement'])
    ];
}

/** Stored with an interview. The question is a copy, so editing the original changes nothing here. */
export const SetupSchema = z.object({
    roundMinutes: roundMinutes.default(DEFAULT_ROUND_MINUTES),
    question: QuestionDraftSchema.optional()
});
export type Setup = z.infer<typeof SetupSchema>;

/** Room.problemId when the question is in the setup. Not the id of any built-in problem. */
export const OWN_QUESTION_ID = 'own-question';

export const CreateInterviewSchema = z.object({
    mode: z.enum(['company', 'solo']),
    track: z.enum(['HLD', 'LLD']),
    problemId: z.string().regex(/^[a-z0-9-]{1,64}$/).refine((id) => id !== OWN_QUESTION_ID).optional(),
    /** One of the caller's own questions, instead of problemId. */
    questionId: z.number().int().positive().max(2147483647).optional(),
    roundMinutes: roundMinutes.default(DEFAULT_ROUND_MINUTES),
    // Off unless the person creating the interview asks for it.
    aiEnabled: z.boolean().default(false)
})
    .refine((i) => (i.problemId === undefined) !== (i.questionId === undefined))
    // System design rooms put the brief in the notes, which has no place for an own question
    .refine((i) => i.questionId === undefined || i.track === 'LLD')
    .refine((i) => i.roundMinutes !== 0 || i.mode === 'solo');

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

export const ClueSchema = z.object({
    stage: z.enum(['CLARIFY', 'ENTITIES', 'DIAGRAM', 'CODE', 'EXTEND']),
    /** The count the caller sees now, so a double click uses only one. */
    current: z.number().int().min(0).max(1000)
});
export const CluesUsedSchema = z.record(z.number().int().min(0));

export const AiToggleSchema = z.object({ enabled: z.boolean() });
