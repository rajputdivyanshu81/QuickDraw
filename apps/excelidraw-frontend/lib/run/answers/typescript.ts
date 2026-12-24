import { ARRAYS } from "./typescript/arrays";
import { DYNAMIC_PROGRAMMING } from "./typescript/dynamic-programming";
import { FIRST_SET } from "./typescript/first-set";
import { GRAPHS } from "./typescript/graphs";
import { GREEDY_AND_INTERVALS } from "./typescript/greedy-and-intervals";
import { HEAP_AND_BACKTRACKING } from "./typescript/heap-and-backtracking";
import { LISTS_AND_MATH } from "./typescript/lists-and-math";
import { NODES } from "./typescript/nodes";
import { STACK_AND_SEARCH } from "./typescript/stack-and-search";
import { TREES } from "./typescript/trees";

/** One good solution for every problem in config/dsa-tests.ts. Only for tests: never import it in the site. */
export const TYPESCRIPT_ANSWERS: Record<string, string> = {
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
};
