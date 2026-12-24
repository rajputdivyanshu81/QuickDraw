import type { Param, ProblemTests, TestCase, Value, ValueType } from "@/config/dsa-tests";
import { caseOf, inputsOf } from "@/config/dsa-cases";
import type { DsaExample } from "@/config/dsa/types";
import type { OwnCase } from "./types";

export const MAX_OWN_CASES = 10;

const isInt = (value: Value) => Number.isInteger(value) && Math.abs(value as number) <= 2147483647;

function fits(value: Value, type: ValueType): boolean {
    if (type === "int") return isInt(value);
    if (type === "float") return typeof value === "number";
    if (type === "bool") return typeof value === "boolean";
    if (type === "string") return typeof value === "string";
    if (!Array.isArray(value)) return false;
    if (type === "list") return value.every(isInt);
    if (type === "tree") return isTree(value);
    return value.every((item) => fits(item, type.slice(0, -2) as ValueType));
}

/** Level by level, with null for a missing child. Every value after the first needs a place under a node. */
function isTree(values: Value[]): boolean {
    let places = 1;
    return values.every((value) => {
        if (places-- === 0 || !(value === null || isInt(value))) return false;
        if (value !== null) places += 2;
        return true;
    });
}

const NAMES: Record<ValueType, string> = {
    int: "a whole number", float: "a number", bool: "true or false", string: 'a text in "quotes"',
    "int[]": "a list such as [1, 2]", "float[]": "a list such as [1.5, 2]", "string[]": 'a list such as ["a", "b"]',
    "int[][]": "a list of lists such as [[1, 2], [3]]", "string[][]": 'a list of lists such as [["a"], ["b"]]',
    list: "a list such as [1, 2]", "list[]": "a list of lists such as [[1, 2], [3]]", tree: "a tree such as [1, 2, null, 3]",
};

function checkCalls({ name, setup = [], methods = [] }: ProblemTests, [operations, values]: Value[]): string | null {
    if (!Array.isArray(operations) || !Array.isArray(values) || operations.length !== values.length) {
        return "operations and values need the same number of items.";
    }
    for (const [i, operation] of operations.entries()) {
        const method = methods.find((m) => m.name === operation);
        if (i === 0 ? operation !== name : !method) {
            return i === 0 ? `The first operation has to be "${name}".` : `There is no method called ${JSON.stringify(operation)}.`;
        }
        const params: Param[] = method?.params ?? setup;
        const args = values[i];
        if (!Array.isArray(args) || args.length !== params.length || !params.every((p, at) => fits(args[at], p.type))) {
            return `${operation} needs [${params.map((p) => p.name).join(", ")}] in values.`;
        }
    }
    return operations.length ? null : `The first operation has to be "${name}".`;
}

function parseLine(line: string, tests: ProblemTests): Value[] {
    let inputs: [string, Value][];
    try {
        inputs = inputsOf({ input: line });
    } catch {
        throw new Error("It has to look like the examples of the problem.");
    }
    const names = tests.params.map((p) => p.name);
    if (inputs.map(([name]) => name).join() !== names.join()) throw new Error(`It needs ${names.join(" and ")}, written as in the examples.`);
    const args = inputs.map(([, value]) => value);
    const problem = tests.methods
        ? checkCalls(tests, args)
        : tests.params.flatMap((p, i) => (fits(args[i], p.type) ? [] : [`${p.name} has to be ${NAMES[p.type]}.`]))[0];
    if (problem) throw new Error(problem);
    return args;
}

/** One case for each line. Only for the examples it is known what comes out. Throws an error with a text for people. */
export function parseOwnCases(text: string, tests: ProblemTests, examples: DsaExample[]): OwnCase[] {
    const known: TestCase[] = examples.map(caseOf);
    const lines = text.split("\n").map((line, i) => [line.trim(), i + 1] as const).filter(([line]) => line);
    if (!lines.length) throw new Error("There are no test cases. Write one, or put the examples back.");
    if (lines.length > MAX_OWN_CASES) throw new Error(`Run takes up to ${MAX_OWN_CASES} test cases at once.`);
    return lines.map(([line, number]) => {
        try {
            const args = parseLine(line, tests);
            return known.find((k) => JSON.stringify(k.args) === JSON.stringify(args)) ?? { args };
        } catch (e) {
            throw new Error(`Test case in line ${number}: ${(e as Error).message}`);
        }
    });
}
