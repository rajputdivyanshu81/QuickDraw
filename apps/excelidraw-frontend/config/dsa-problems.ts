import { byDifficulty } from "./by-difficulty";
import { ARRAYS } from "./dsa/arrays";
import { DYNAMIC_PROGRAMMING } from "./dsa/dynamic-programming";
import { FIRST_SET } from "./dsa/first-set";
import { GRAPHS } from "./dsa/graphs";
import { GREEDY_AND_INTERVALS } from "./dsa/greedy-and-intervals";
import { HEAP_AND_BACKTRACKING } from "./dsa/heap-and-backtracking";
import { LISTS_AND_MATH } from "./dsa/lists-and-math";
import { NODES } from "./dsa/nodes";
import { STACK_AND_SEARCH } from "./dsa/stack-and-search";
import { TREES } from "./dsa/trees";
import type { DsaProblem } from "./dsa/types";

export type { DsaProblem };

/** The NeetCode 150, in our own words. Read the note in ./dsa/types.ts before you add a problem. */
export const DSA_PROBLEMS: DsaProblem[] = byDifficulty([
    ...FIRST_SET,
    ...ARRAYS,
    ...STACK_AND_SEARCH,
    ...LISTS_AND_MATH,
    ...NODES,
    ...TREES,
    ...HEAP_AND_BACKTRACKING,
    ...GRAPHS,
    ...DYNAMIC_PROGRAMMING,
    ...GREEDY_AND_INTERVALS,
]);
