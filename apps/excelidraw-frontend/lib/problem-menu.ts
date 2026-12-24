/** The menus are long, and every title starts with the same words. */
export const shortTitle = (title: string) => title.replace(/^Design (?:(?:an?|the) )?/, "");

/** Easiest first, for the groups of a menu. */
export function inGroups<T extends { difficulty: string }>(problems: readonly T[]): [string, T[]][] {
    return ["Easy", "Medium", "Hard"]
        .map((difficulty): [string, T[]] => [difficulty, problems.filter((p) => p.difficulty === difficulty)])
        .filter(([, group]) => group.length > 0);
}
