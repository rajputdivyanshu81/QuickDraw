import { ARRAYS } from "./dsa-tests/arrays";
import { DYNAMIC_PROGRAMMING } from "./dsa-tests/dynamic-programming";
import { FIRST_SET } from "./dsa-tests/first-set";
import { GRAPHS } from "./dsa-tests/graphs";
import { GREEDY_AND_INTERVALS } from "./dsa-tests/greedy-and-intervals";
import { HEAP_AND_BACKTRACKING } from "./dsa-tests/heap-and-backtracking";
import { LISTS_AND_MATH } from "./dsa-tests/lists-and-math";
import { NODES } from "./dsa-tests/nodes";
import { STACK_AND_SEARCH } from "./dsa-tests/stack-and-search";
import { TREES } from "./dsa-tests/trees";
import type { ProblemTests } from "./dsa-tests/types";

export type { Method, Param, ProblemTests, Signature, TestCase, Value, ValueType } from "./dsa-tests/types";

/** By the id of the problem. Only for lib/run, which a room loads when somebody runs code. */
export const DSA_TESTS: Record<string, ProblemTests> = {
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
