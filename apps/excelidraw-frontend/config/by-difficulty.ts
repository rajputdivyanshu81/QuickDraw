const ORDER = { Easy: 0, Medium: 1, Hard: 2 };

/** Easiest first. Problems of the same difficulty keep their order. */
export const byDifficulty = <T extends { difficulty: keyof typeof ORDER }>(problems: T[]): T[] =>
    [...problems].sort((a, b) => ORDER[a.difficulty] - ORDER[b.difficulty]);
