import { ARRAYS } from "./python/arrays";
import { DYNAMIC_PROGRAMMING } from "./python/dynamic-programming";
import { FIRST_SET } from "./python/first-set";
import { GRAPHS } from "./python/graphs";
import { GREEDY_AND_INTERVALS } from "./python/greedy-and-intervals";
import { HEAP_AND_BACKTRACKING } from "./python/heap-and-backtracking";
import { LISTS_AND_MATH } from "./python/lists-and-math";
import { NODES } from "./python/nodes";
import { STACK_AND_SEARCH } from "./python/stack-and-search";
import { TREES } from "./python/trees";

/** One good solution for every problem in config/dsa-tests.ts. Only for tests: never import it in the site. */
export const PYTHON_ANSWERS: Record<string, string> = {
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
