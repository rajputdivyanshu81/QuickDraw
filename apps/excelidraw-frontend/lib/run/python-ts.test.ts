import { spawnSync } from "node:child_process";
import { transform } from "sucrase";
import { describe, expect, it } from "vitest";
import { caseOf, inputsOf } from "@/config/dsa-cases";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { DSA_TESTS, type ProblemTests, type TestCase, type Value, type ValueType } from "@/config/dsa-tests";
import { isRight } from "./compare";
import { PYTHON_ANSWERS } from "./answers/python";
import { TYPESCRIPT_ANSWERS } from "./answers/typescript";
import { pythonTests } from "./python";
import { MAX_ANSWER_VALUES, type TestWriter } from "./types";
import { removeExports, typescriptTests } from "./typescript";

const MARK = "@@mark:";

interface Ran {
    /** What the program printed, without the mark lines */
    printed: string;
    results: { case: number; value?: Value; error?: string }[];
    error: string;
}

function read(output: string, error: string): Ran {
    const lines = output.split(/(?<=\n)/);
    return {
        printed: lines.filter((line) => !line.startsWith(MARK)).join(""),
        results: lines.filter((line) => line.startsWith(MARK)).map((line) => JSON.parse(line.slice(MARK.length))),
        error,
    };
}

const python = ["python3", "python"].find(
    (name) => spawnSync(name, ["-c", "import sys; sys.exit(sys.version_info < (3, 10))"]).status === 0,
);

/** Runs all programs one after the other in one process, close to what Pyodide does. */
const PYTHON_LOOP = `
import contextlib, io, json, sys, traceback
done = []
for text in json.load(sys.stdin):
    output, error = io.StringIO(), ""
    with contextlib.redirect_stdout(output):
        try:
            exec(compile(text, "<exec>", "exec"), {"__name__": "__main__"})
        except BaseException:
            error = traceback.format_exc()
    done.append([output.getvalue(), error])
print(json.dumps(done))
`;

async function runPython(programs: string[]): Promise<Ran[]> {
    const ran = spawnSync(python!, ["-X", "utf8", "-c", PYTHON_LOOP], {
        input: JSON.stringify(programs), encoding: "utf8", maxBuffer: 2 ** 26,
    });
    if (ran.status !== 0) throw new Error(ran.stderr);
    return JSON.parse(ran.stdout).map(([output, error]: [string, string]) => read(output, error));
}

const AsyncFunction = (async () => {}).constructor as new (...args: string[]) => (console: object) => Promise<void>;

async function runTypeScript(programs: string[]): Promise<Ran[]> {
    const done: Ran[] = [];
    for (const program of programs) {
        let output = "";
        let error = "";
        const log = (...parts: unknown[]) => {
            output += parts.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join(" ") + "\n";
        };
        try {
            // As in browser.ts and worker-source.ts
            const { code } = transform(program, { transforms: ["typescript"], disableESTransforms: true });
            await new AsyncFunction("console", `"use strict"; ${code}`)({ log });
        } catch (thrown) {
            error = String(thrown);
        }
        done.push(read(output, error));
    }
    return done;
}

const PROBLEMS = DSA_PROBLEMS.map(({ id, examples }) => {
    const tests = DSA_TESTS[id];
    for (const example of examples) expect(inputsOf(example).map(([name]) => name)).toEqual(tests.params.map((p) => p.name));
    return { id, tests, cases: [...examples.map(caseOf), ...tests.cases] };
});

const SAMPLES: Record<ValueType, Value[]> = {
    int: [0, -7, 1000000000],
    float: [0, -2.5, 123456.789],
    "float[]": [[], [0.1, -3]],
    bool: [true, false],
    string: ["", "a \"b\" \\n 'c'\n${d} \u00e9 \u{1f600} \u2028"],
    "int[]": [[], [1, -2]],
    "string[]": [[], ["", "x"]],
    "int[][]": [[], [[], [1]]],
    "string[][]": [[["a"], []]],
    list: [[], [3, 8, 5]],
    "list[]": [[], [[], [1, 2]]],
    tree: [[], [7, 4, 9, null, 5, 8], [1, null, 2, null, 3]],
};
const TYPES = Object.keys(SAMPLES) as ValueType[];

const takes = (type: ValueType, returns = type): ProblemTests =>
    ({ name: "same", params: [{ name: "value", type }], returns, cases: [] });

interface Language {
    writer: TestWriter;
    run(programs: string[]): Promise<Ran[]>;
    answers: Record<string, string>;
    /** A function called same that gives its value back */
    same: string;
}

function checkLanguage({ writer, run, answers, same }: Language) {
    it("agrees with every expected value", async () => {
        const ran = await run(PROBLEMS.map((p) => writer.program(answers[p.id], p.tests, p.cases, MARK)));
        PROBLEMS.forEach((p, i) => {
            const wrong = p.cases.flatMap(({ args, expected }, at) => {
                const { value = null, error } = ran[i].results[at] ?? {};
                return !error && isRight(value, expected, p.tests) ? [] : [{ args, expected, value, error }];
            });
            expect({ ...ran[i], results: wrong }, p.id).toEqual({ printed: "", error: "", results: [] });
        });
    });

    it("has starters that run, alone and with the tests", async () => {
        const starters = PROBLEMS.map((p) => writer.starter(p.tests, p.cases[0]));
        for (const ran of await run(starters)) {
            expect(ran.error).toBe("");
            expect(ran.printed).toMatch(/^(0|0\.0|\[\]|false|)\n$/i);
        }
        const tested = await run(PROBLEMS.map((p, i) => writer.program(starters[i], p.tests, p.cases, MARK)));
        PROBLEMS.forEach((p, i) => {
            expect(tested[i].error).toBe("");
            expect(tested[i].results.map((r) => "value" in r)).toEqual(p.cases.map(() => true));
        });
    });

    it("has starters whose main part prints the first example", async () => {
        // The solved function takes the place of the empty one
        const programs = PROBLEMS.map((p) => {
            const starter = writer.starter(p.tests, p.cases[0]);
            const main = starter.slice(starter.search(/^(if __name__|console\.log|const values)/m));
            return `${answers[p.id]}\n${main}`;
        });
        (await run(programs)).forEach((ran, i) => {
            expect(ran.error).toBe("");
            const { tests, cases: [{ expected }] } = PROBLEMS[i];
            const json = ran.printed.replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false").replace(/\bNone\b/g, "null").replace(/'/g, '"');
            expect(isRight(tests.returns === "string" ? ran.printed.slice(0, -1) : JSON.parse(json), expected, tests), PROBLEMS[i].id).toBe(true);
        });
    });

    it("takes and gives back every type", async () => {
        const programs = TYPES.map((type) =>
            writer.program(same, takes(type), SAMPLES[type].map((value) => ({ args: [value], expected: value })), MARK));
        (await run(programs)).forEach((ran, i) => {
            expect(ran, TYPES[i]).toEqual({
                printed: "", error: "", results: SAMPLES[TYPES[i]].map((value, at) => ({ case: at, value })),
            });
        });
        const starters = TYPES.flatMap((type) =>
            SAMPLES[type].map((value) => writer.starter(takes(type), { args: [value], expected: value })));
        for (const ran of await run(starters)) expect(ran.error).toBe("");
    });

    it("says that the function is missing", async () => {
        const [ran] = await run([writer.program("", takes("int"), [{ args: [1], expected: 1 }, { args: [2], expected: 2 }], MARK)]);
        const error = "There is no function called same.";
        expect(ran.results).toEqual([{ case: 0, error }, { case: 1, error }]);
    });
}

/** Runs the same function with one value for each program, and gives back the first result. */
async function results(run: Language["run"], writer: TestWriter, all: [code: string, type: ValueType, value: Value][]) {
    const ran = await run(all.map(([code, type, value]) => writer.program(code, takes(type), [{ args: [value], expected: value }], MARK)));
    return ran.map((one) => {
        expect(one.error).toBe("");
        const { value, error } = one.results[0];
        return error ?? value;
    });
}

describe.skipIf(!python)("Python", () => {
    checkLanguage({
        writer: pythonTests, run: runPython, answers: PYTHON_ANSWERS,
        same: "def same(value):\n    return value\n",
    });

    it("reports errors with the line, and goes on", async () => {
        const code = `import sys

def deep(n):
    return deep(n + 1)

def same(value):
    if value == 0:
        return 1 / value
    if value == 1:
        sys.exit("bye")
    if value == 2:
        return deep(0)
    if value == 3:
        assert False
    return value
`;
        const cases = [0, 1, 2, 3, 4].map((n) => ({ args: [n], expected: n }));
        const [ran, extra] = await runPython([
            pythonTests.program(code, takes("int"), cases, MARK),
            pythonTests.program("def same():\n    pass", takes("int"), cases.slice(0, 1), MARK),
        ]);
        expect(ran.results.map((r) => r.error ?? r.value)).toEqual([
            "ZeroDivisionError: division by zero (line 8)",
            "SystemExit: bye (line 10)",
            expect.stringMatching(/^RecursionError: maximum recursion depth exceeded.* \(line 4\)$/),
            "AssertionError (line 14)",
            4,
        ]);
        expect(extra.results[0].error).toBe("TypeError: same() takes 0 positional arguments but 1 was given");
    });

    it("shows answers that are wrong in kind as readable text", async () => {
        expect(await results(runPython, pythonTests, [
            ["def same(v): return (v, True)", "int[]", [1]],
            ["def same(v): return 1", "bool", true],
            ["def same(v): return float('nan')", "int", 1],
            ["def same(v): return 10 ** 5000", "int", 1],
            ["def same(v): return {1}", "int[]", [1]],
            ["def same(v): pass", "int", 1],
            ["def same(v): return [5, 8]", "list", [5, 8]],
            ["def same(v): return [1]", "tree", [1]],
        ])).toEqual([[[1], true], 1, "nan", "<int>", "{1}", null, ["not a ListNode: [5, 8]"], ["not a TreeNode: [1]"]]);
    });

    it("cuts an answer that goes round in a circle", async () => {
        const [list, tree, array] = await results(runPython, pythonTests, [
            ["def same(v):\n    v.next.next = v\n    return v", "list", [1, 2]],
            ["def same(v):\n    v.left = v.right = v\n    return v", "tree", [1]],
            ["def same(v):\n    v += [v, v]\n    return v", "int[]", [1]],
        ]) as Value[][];
        expect(list).toHaveLength(MAX_ANSWER_VALUES);
        expect(tree).toHaveLength(MAX_ANSWER_VALUES);
        expect(JSON.stringify(array).length).toBeLessThan(MAX_ANSWER_VALUES * 210);
    });

    it("lets a syntax error and an error outside the function go up", async () => {
        const [syntax, outside] = await runPython([
            pythonTests.program("x = 1\ndef same(value)\n    return value", takes("int"), [{ args: [1], expected: 1 }], MARK),
            pythonTests.program("x = 1\nx.y", takes("int"), [{ args: [1], expected: 1 }], MARK),
        ]);
        expect(syntax.results).toEqual([]);
        expect(syntax.error).toMatch(/File "main\.py", line 2\n[\s\S]*SyntaxError: /);
        expect(outside.results).toEqual([]);
        expect(outside.error).toMatch(/File "main\.py", line 2, in <module>\n[\s\S]*AttributeError: /);
    });

    it("keeps what the person prints apart, and does not run their main part", async () => {
        const code = `print("start", end="")
def same(value):
    print("value", value, end="" if value else "\\n")
    return value
if __name__ == "__main__":
    print("main")
`;
        const [ran] = await runPython([
            pythonTests.program(code, takes("int"), [1, 0].map((n) => ({ args: [n], expected: n })), MARK),
        ]);
        expect(ran.printed).toBe("startvalue 1\nvalue 0\n");
        expect(ran.results).toEqual([{ case: 0, value: 1 }, { case: 1, value: 0 }]);
    });

    it("works with dataclasses, own names and an exit outside the function", async () => {
        const node = `from __future__ import annotations
from dataclasses import dataclass
import io, sys

@dataclass
class ListNode:
    val: int
    next: ListNode | None

def print(*args): raise ValueError
json = list = isinstance = repr = len = print
sys.stdout = io.StringIO()

def same(value):
    return ListNode(0, value) if type(value) is ListNode else "other class"

sys.exit()
`;
        expect(await results(runPython, pythonTests, [
            [node, "list", [1, 2]],
            ["import sys\nsys.exit(3)\ndef same(v): return v", "int", 1],
        ])).toEqual([[0, 1, 2], "SystemExit: 3 (line 2)"]);
    });
});

describe("TypeScript", () => {
    checkLanguage({
        writer: typescriptTests, run: runTypeScript, answers: TYPESCRIPT_ANSWERS,
        same: "const same = async <T>(value: T): Promise<T> => value // the end",
    });

    it("reports errors, and goes on", async () => {
        const code = `function deep(n: number): number { return deep(n + 1) + 1; }
function same(value: number) {
    if (value === 0) return (null as any).x;
    if (value === 1) throw "bad";
    if (value === 2) return deep(0);
    if (value === 3) return Promise.reject(new RangeError());
    return value;
}`;
        const [ran] = await runTypeScript([
            typescriptTests.program(code, takes("int"), [0, 1, 2, 3, 4].map((n) => ({ args: [n], expected: n })), MARK),
        ]);
        expect(ran.results.map((r) => r.error ?? r.value)).toEqual([
            "TypeError: Cannot read properties of null (reading 'x')", "bad",
            "RangeError: Maximum call stack size exceeded", "RangeError", 4,
        ]);
    });

    it("shows answers that are wrong in kind as readable text", async () => {
        const all: [string, ValueType, Value, Value][] = [
            ["undefined", "list", [], "undefined"],
            ["NaN", "int", 1, "NaN"],
            ["[1, undefined, , -Infinity]", "int[]", [1], [1, "undefined", "undefined", "-Infinity"]],
            ["10n", "int", 10, "10n"],
            ["new Map([['a', [1]]])", "string[][]", [], 'Map [["a",[1]]]'],
            ["new Set([1])", "int[]", [1], "Set [1]"],
            ["Object.create(null)", "int", 1, "{}"],
            ["1", "bool", true, 1],
            ["[5, 8]", "list", [5, 8], ["not a ListNode: [5,8]"]],
            ["[1]", "tree", [1], ["not a TreeNode: [1]"]],
        ];
        expect(await results(runTypeScript, typescriptTests, all.map(([answer, type, value]) =>
            [`const same = (value: unknown) => ${answer}`, type, value]))).toEqual(all.map(([, , , shown]) => shown));
    });

    it("cuts an answer that goes round in a circle", async () => {
        const [list, tree, array] = await results(runTypeScript, typescriptTests, [
            ["function same(v: any) { v.next.next = v; return v; }", "list", [1, 2]],
            ["function same(v: any) { v.left = v.right = v; return v; }", "tree", [1]],
            ["function same(v: any) { v.push(v, v); return v; }", "int[]", [1]],
        ]) as Value[][];
        expect(list).toHaveLength(MAX_ANSWER_VALUES);
        expect(tree).toHaveLength(MAX_ANSWER_VALUES);
        expect(JSON.stringify(array).length).toBeLessThan(MAX_ANSWER_VALUES * 210);
    });

    it("lets a syntax error and an error outside the function go up", async () => {
        const cases = [{ args: [1], expected: 1 }];
        const [syntax, open, outside] = await runTypeScript([
            typescriptTests.program("const x = 1;\nfunction same(value { return value; }", takes("int"), cases, MARK),
            typescriptTests.program("function same(value: number) {\n    return value;\n", takes("int"), cases, MARK),
            typescriptTests.program("null!.x;", takes("int"), cases, MARK),
        ]);
        expect(syntax).toEqual({ printed: "", results: [], error: expect.stringMatching(/^SyntaxError: .*\(2:/) });
        expect(open).toEqual({ printed: "", results: [], error: expect.stringMatching(/^SyntaxError: /) });
        expect(outside).toEqual({ printed: "", results: [], error: expect.stringMatching(/^TypeError: /) });
    });

    it("works with own names, own classes and exports", async () => {
        const code = `export class ListNode { val = 0; next: ListNode | null = null; mine = true }
const JSON = 1, String = 2, Array = 3, Object = 4, cases = 5, mark = 6, answer = 7, print = 8, i = 9;
export default function same(value: any) {
    console.log("export const a");
    return value.mine && value.next.mine ? value : null;
}
export { same as other };`;
        const [ran] = await runTypeScript([typescriptTests.program(code, takes("list"), [{ args: [[1, 2]], expected: [1, 2] }], MARK)]);
        expect(ran).toEqual({ printed: "export const a\n", error: "", results: [{ case: 0, value: [1, 2] }] });
    });

    it("removes export only where it is code", () => {
        const kept = [
            '"export const a"', "'it\\'s export const a'", "`\nexport const a`", "// export const a",
            "/*\nexport const a */", "x.export", "{ export: 1 }", "/['\"`]/.test(s)", "(c) => /`/.test(c)", "a / b",
        ];
        for (const code of kept) {
            expect(removeExports(`f(${code}\n);\nexport const b = 1;`)).toBe(`f(${code}\n);\n       const b = 1;`);
        }
        expect(removeExports("s.map((c) => /`/);\nexport const a = `b`;")).toBe("s.map((c) => /`/);\n       const a = `b`;");
        expect(removeExports("export default same;")).toBe("               same;");
        expect(removeExports("export async function f() {}")).toBe("       async function f() {}");
        expect(removeExports("export {\n    a,\n};")).toBe("        \n      \n ;");
        expect(removeExports("export type { A };\nexport type B = 1;")).toBe("                 ;\n       type B = 1;");
    });
});
