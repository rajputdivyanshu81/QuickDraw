import { AiRatingSchema, AiScoresSchema, ScoresSchema } from '@repo/common/interview';

/** `scores` is free-form JSON in the database, so copy out only known rubric items. */
export function pickScores(author: 'HUMAN' | 'AI', scores: unknown): Record<string, unknown> {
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

export function averageScore(scores: unknown): number | null {
    const values = Object.values(pickScores('HUMAN', scores)) as number[];
    return values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
}
