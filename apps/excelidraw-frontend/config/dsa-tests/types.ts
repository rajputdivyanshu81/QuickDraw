/**
 * What "Run tests" checks for the problems in dsa-problems.ts. The two examples of a problem are
 * its first tests, so only further cases are here. Everything reaches the browser, so candidates
 * could read it: it must not hold solutions or hints. The answers are checked with real solutions
 * in lib/run/*.test.ts.
 */

/** list is a linked list and tree a binary tree. Both are written as in the examples. */
export type ValueType =
    | "int" | "float" | "bool" | "string" | "int[]" | "float[]" | "string[]" | "int[][]" | "string[][]"
    | "list" | "list[]" | "tree";

export type Value = number | boolean | string | null | Value[];

export interface Signature {
    /** The function to write. */
    name: string;
    /** In the order of the examples, and with the same names. */
    params: { name: string; type: ValueType }[];
    returns: ValueType;
    /**
     * When the order of the answer does not matter: "outer" for the order of its items, "all" also
     * for the order inside each item. The problem has to say so.
     */
    anyOrder?: "outer" | "all";
}

export interface TestCase {
    args: Value[];
    expected: Value;
}

export interface ProblemTests extends Signature {
    /** Small, because the values are written into the program. */
    cases: TestCase[];
}

export const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
