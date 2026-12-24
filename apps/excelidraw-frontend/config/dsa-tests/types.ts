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

export interface Param {
    /** One word in small letters, as in the examples. */
    name: string;
    type: ValueType;
}

export interface Method {
    name: string;
    params: Param[];
    /** null when it gives nothing back. */
    returns: ValueType | null;
}

/** What the person writes: one function, or a class when there are `methods`. */
export interface Signature {
    /** The function, or the class. */
    name: string;
    /** In the order of the examples, and with the same names. For a class see `classTests`. */
    params: Param[];
    returns: ValueType;
    /**
     * When the order of the answer does not matter: "outer" for the order of its items, "all" also
     * for the order inside each item. The problem has to say so.
     */
    anyOrder?: "outer" | "all";
    /** The function changes its first parameter and gives nothing back. `returns` is the type of that parameter. */
    inPlace?: true;
    /**
     * A second function to write. It takes the text that the first one made, and its answer, which has
     * the type `returns`, is what the tests look at.
     */
    then?: string;
    /** For a class. */
    methods?: Method[];
    /** What goes into the constructor of the class. */
    setup?: Param[];
    /** For problems with a node class of their own. */
    custom?: Record<"java" | "python" | "cpp" | "typescript", CustomCode>;
}

export interface CustomCode {
    starter: string;
    /** The inside of a function that has the parameters above, calls the person's function and returns the answer. */
    call: string;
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

/**
 * Tests for a class. Each case has two lists, as the examples `operations = ["Counter", "add", "total"],
 * values = [[10], [5], []]`: what is called, starting with the class itself, and what goes into each
 * call. The expected list has one answer for each call, and null where nothing comes back.
 */
export const classTests = (name: string, setup: Param[], methods: Method[], cases: TestCase[]): ProblemTests => ({
    name, setup, methods, cases,
    params: [{ name: "operations", type: "string[]" }, { name: "values", type: "int[][]" }],
    returns: "int[]",
});
