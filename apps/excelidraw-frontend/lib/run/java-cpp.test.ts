import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_CODE_CHARS } from "@repo/common/code";
import { MAX_RUN_CODE_CHARS } from "@repo/common/run";
import { afterAll, describe, expect, it, vi } from "vitest";
import { caseOf } from "@/config/dsa-cases";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { classTests } from "@/config/dsa-tests/types";
import { DSA_TESTS, type ProblemTests, type TestCase, type Value, type ValueType } from "@/config/dsa-tests";
import { isChosen } from "@/config/dsa-tests/only";
import { CPP_ANSWERS } from "./answers/cpp";
import { JAVA_ANSWERS } from "./answers/java";
import { cppTests } from "./cpp";
import { javaTests, plainJava } from "./java";
import { TEST_SECONDS } from "./types";

const MARK = "@@run-7f\"\\?%d@@";

const PROBLEMS = DSA_PROBLEMS.map((problem) => {
    const tests = DSA_TESTS[problem.id];
    const examples = problem.examples.map(caseOf);
    return { id: problem.id, tests, examples, cases: [...examples, ...tests.cases] };
});

/** With a solution in these languages. The others are solved in Python and TypeScript, and here only start and run. */
const SOLVED = PROBLEMS.filter(({ id }) => id in JAVA_ANSWERS);
const TO_COMPILE = PROBLEMS.filter(isChosen);

const ODD_TEXTS = ["", "a\"b\\c", "line\nend\r\t\0" + "1", "é ß 漢 😀", "\\u0041 \\n %d %s", "what??/ ??)", "\u0085\u2028\u007f", "null"];
const TYPE_VALUES: Record<ValueType, Value[]> = {
    "int": [0, -1, 2147483647, -2147483648],
    "float": [0, -2.5, 1e-7, 123456.789],
    "float[]": [[], [0.1], [-1.5, 3]],
    "bool": [true, false],
    "string": ODD_TEXTS,
    "int[]": [[], [0], [-2147483648, 5]],
    "string[]": [[], ["a"], ["a", "b"], ODD_TEXTS],
    "int[][]": [[], [[]], [[1]], [[1, 2], [], [3]]],
    "string[][]": [[], [[]], [["a", "b"]], [["a"], [], ODD_TEXTS]],
    "list": [[], [0], [1, 2, 3]],
    "list[]": [[], [[]], [[1]], [[1, 2], [], [3]]],
    "tree": [[], [0], [1, null, 2, 3], [1, 2, null, null, 3, 4, 5], [5, 4, 8, 11, null, 13, 4, 7, 2, null, null, null, 1]],
};

/** A function that gives back what it gets */
const echo = (type: ValueType): ProblemTests => ({ name: "echo", params: [{ name: "value", type }], returns: type, cases: [] });
const echoCases = (type: ValueType) => TYPE_VALUES[type].map((value) => ({ args: [value], expected: value }));

const withAnswer = (starter: string, answer: string) =>
    starter.replace(/\n *\/\/ Write your answer here\n.*/, () => answer);

const TYPES = Object.keys(TYPE_VALUES) as ValueType[];
const WRITERS = [["Java", javaTests], ["C++", cppTests]] as const;

describe("plainJava", () => {
    it("removes public only in front of the outer types", () => {
        const code = "public final class A {\n    public int x;\n    public class B {}\n}\npublic interface C {}\n@Deprecated public enum D { E }\npublic record R(int a) {}\n";
        expect(plainJava(code)).toBe("       final class A {\n    public int x;\n    public class B {}\n}\n       interface C {}\n@Deprecated        enum D { E }\n       record R(int a) {}\n");
    });

    it("removes the package and keeps every line", () => {
        const code = "// package a;\r\n  package com.a\n    .b_1 ;\r\nimport java.util.List;\n";
        expect(plainJava(code)).toBe(`// package a;\r\n${" ".repeat(15)}\n${" ".repeat(10)}\r\nimport java.util.List;\n`);
        // Not finished, so the import must stay
        expect(plainJava("package com.a\nimport java.util.List;")).toBe("package com.a\nimport java.util.List;");
    });

    it("is not confused by comments, texts and characters", () => {
        const tricky = [
            "/* } public class X { */", "// { public", "class A {", "    char a = '{', b = '\\'', c = '\"', d = '\\\\';",
            "    String s = \"}\\\"} public class\";", "    String t = \"\"\"\n        } \" \"\" \\\"\"\" } public class\n        \"\"\";",
            "    public int publicly;", "}",
        ].join("\n");
        expect(plainJava(`${tricky}\npublic class B {}`)).toBe(`${tricky}\n       class B {}`);
        expect(plainJava("class A { String s = \"open; }\n")).toBe("class A { String s = \"open; }\n");
        expect(plainJava("/* never closed public class A {}")).toBe("/* never closed public class A {}");
    });
});

describe("programs", () => {
    const { tests, cases } = PROBLEMS.find((p) => p.id === "two-sum")!;

    it("keep the person's code in front, each part at its place", () => {
        const java = "package a;\npublic class Main {\n    public static void main(String[] a) { String s = \"void main(\"; }\n}\n";
        const lines = javaTests.program(java, tests, cases, MARK).split("\n");
        expect(lines.slice(0, 4)).toEqual([
            "          ", "       class Main {", "    public static void mai_(String[] a) { String s = \"void main(\"; }", "}",
        ]);
        const cpp = "#include <vector>\nint main() { }";
        expect(cppTests.program(cpp, tests, cases, MARK).startsWith(`${cpp}\n\n#line 1 "tests"\n`)).toBe(true);
    });

    it("have exactly one main", () => {
        const program = (code: string) => cppTests.program(code, tests, cases, MARK);
        const added = /\nint main\(\) \{\}\n$/;
        expect(program("class Solution {};")).toMatch(added);
        expect(program("// int main() {}\nstruct A { void main() {} };")).toMatch(added);
        expect(program("auto text = R\"x(int main() \")\" )x\";")).toMatch(added);
        expect(program("int million = 1'000'000; int main ( ) {}")).not.toMatch(added);
        expect(program("char c = '{'; char d = '\\''; signed\nmain() {}")).not.toMatch(added);
        expect(javaTests.program("class A { static void main ( String[] a) {} }", tests, cases, MARK).match(/void\s+main\s*\(/g)).toHaveLength(1);
    });

    it("are only the person's code when a bracket is missing at the end", () => {
        const code = "class Solution { // }\n";
        for (const [, writer] of WRITERS) expect(writer.program(code, tests, cases, MARK)).toBe(code);
        expect(cppTests.program("#if A\nvoid f() {\n#else\nvoid g() {\n#endif\n}", tests, cases, MARK)).toContain("run_tests");
    });

    it("use another name when the person has a class RunTests", () => {
        expect(javaTests.program("class RunTests {}", tests, cases, MARK)).toContain("final class RunTests_ {");
    });

    it("write texts and numbers as the language reads them", () => {
        const java = javaTests.program("", echo("string"), echoCases("string"), MARK);
        expect(java).toContain(String.raw`call("a\"b\\c")`);
        expect(java).toContain(String.raw`call("line\012end\015\011\0001")`);
        expect(java).toContain(String.raw`call("\u00e9 \u00df \u6f22 \ud83d\ude00")`);
        expect(java).toContain(String.raw`call("\\u0041 \\n %d %s")`);
        const cpp = cppTests.program("", echo("string"), echoCases("string"), MARK);
        expect(cpp).toContain(String.raw`std::string("line\012end\015\011\0001", 12)`);
        expect(cpp).toContain(String.raw`std::string("\303\251 \303\237 \346\274\242 \360\237\230\200", 14)`);
        expect(cpp).toContain(String.raw`std::string("what\?\?/ \?\?)", 11)`);
        expect(cppTests.program("", echo("int"), echoCases("int"), MARK)).toContain("(-2147483647 - 1)");
    });

    it.each(PROBLEMS)("leave room for the longest file: $id", ({ tests, cases }) => {
        for (const [, writer] of WRITERS) {
            const added = writer.program("", tests, cases, MARK).length;
            expect(added + MAX_CODE_CHARS).toBeLessThan(MAX_RUN_CODE_CHARS);
        }
    });
});

describe("starters", () => {
    it.each(PROBLEMS)("have one place for the answer: $id", ({ id, tests, examples }) => {
        for (const [, writer] of WRITERS) {
            const starter = writer.starter(tests);
            expect(starter.split(/\/\/ Write your (?:answer|code) here/)).toHaveLength(2);
            expect(starter).not.toMatch(/\n\n\n|undefined|[ \t]\n/);
            expect(starter).toMatch(/\n};?\n$/);
        }
        expect(id in CPP_ANSWERS).toBe(id in JAVA_ANSWERS);
    });
});

/*
 * Real compilers, about a minute: RUN_COMPILERS=1 npx vitest run lib/run/java-cpp.test.ts
 * CPP_SHELL="wsl --" uses the g++ of WSL on Windows. The endless loop in C++ needs that or Linux.
 */
vi.setConfig({ maxConcurrency: 40 });
describe.skipIf(!process.env.RUN_COMPILERS)("with real compilers", { timeout: 300_000 }, () => {
    const folder = process.env.RUN_COMPILERS ? mkdtempSync(join(tmpdir(), "run-")) : "";
    afterAll(() => {
        try {
            rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
        } catch {
            // Windows can still hold a file of WSL. It is in the temporary folder.
        }
    });

    const cppShell = (process.env.CPP_SHELL ?? "").split(" ").filter(Boolean);
    const hasWatchdog = process.platform !== "win32" || cppShell.length > 0;

    interface Ran { compiler: string; output: string; errors: string; code: number | null }

    function start(command: string[], cwd: string) {
        return new Promise<Ran>((resolve) => {
            const child = spawn(command[0], command.slice(1), { cwd, stdio: ["ignore", "pipe", "pipe"] });
            const out: Buffer[] = [];
            const err: Buffer[] = [];
            const timer = setTimeout(() => child.kill(), 60_000);
            child.stdout.on("data", (data) => out.push(data));
            child.stderr.on("data", (data) => err.push(data));
            child.on("error", (error) => err.push(Buffer.from(String(error))));
            child.on("close", (code) => {
                clearTimeout(timer);
                const text = (parts: Buffer[]) => Buffer.concat(parts).toString("utf8").replace(/\r\n/g, "\n");
                resolve({ compiler: "", output: text(out), errors: text(err), code });
            });
        });
    }

    let free = Math.min(cpus().length, 4);
    const queue: (() => void)[] = [];
    async function inTurn<T>(work: () => Promise<T>): Promise<T> {
        if (free > 0) free--;
        else await new Promise<void>((resolve) => queue.push(resolve));
        try {
            return await work();
        } finally {
            const next = queue.shift();
            if (next) next();
            else free++;
        }
    }

    const run = {
        "Java": (code: string) => inTurn(async () => {
            const cwd = mkdtempSync(join(folder, "java-"));
            writeFileSync(join(cwd, "prog.java"), code);
            const compiled = await start(["javac", "-J-XX:TieredStopAtLevel=1", "--release", "21", "-encoding", "UTF-8", "-d", ".", "prog.java"], cwd);
            if (compiled.code !== 0) return { ...compiled, compiler: compiled.errors || "failed" };
            // As the service does it: the first class with a method called main
            const main = readdirSync(cwd).filter((f) => f.endsWith(".class")).sort()
                .find((f) => readFileSync(join(cwd, f)).includes("\x01\x00\x04main\x01"));
            return start(["java", "-XX:TieredStopAtLevel=1", "-cp", ".", (main ?? "none").replace(".class", "")], cwd);
        }),
        "C++": (code: string) => inTurn(async () => {
            const cwd = mkdtempSync(join(folder, "cpp-"));
            writeFileSync(join(cwd, "prog.cc"), code);
            const options = hasWatchdog ? ["-std=c++2a", "-O2"] : ["-std=gnu++14"];
            const compiled = await start([...cppShell, "g++", ...options, "-o", "prog.exe", "prog.cc"], cwd);
            if (compiled.code !== 0) return { ...compiled, compiler: compiled.errors || "failed" };
            const ran = await start(cppShell.length ? [...cppShell, "./prog.exe"] : [join(cwd, "prog.exe")], cwd);
            return { ...ran, compiler: "" };
        }),
    };

    /** What the report gets: the answers, and what the code itself printed */
    async function check(language: "Java" | "C++", code: string, tests: ProblemTests, cases: TestCase[]) {
        const writer = language === "Java" ? javaTests : cppTests;
        const ran = await run[language](writer.program(code, tests, cases, MARK));
        const lines = ran.output.split("\n");
        return {
            ...ran,
            results: lines.filter((l) => l.startsWith(MARK)).map((l) => JSON.parse(l.slice(MARK.length))),
            printed: lines.filter((l) => !l.startsWith(MARK)).join("\n"),
        };
    }
    const right = (cases: TestCase[]) => cases.map(({ expected }, i) => ({ case: i, value: expected }));
    const starterOf = (language: "Java" | "C++", tests: ProblemTests) =>
        (language === "Java" ? javaTests : cppTests).starter(tests);

    describe.each(["Java", "C++"] as const)("%s", (language) => {
        const answers = language === "Java" ? JAVA_ANSWERS : CPP_ANSWERS;
        const two = PROBLEMS.find((p) => p.id === "two-sum")!;
        const twoSum = (body: string) => withAnswer(starterOf(language, two.tests), `\n${body}`);
        const list = PROBLEMS.find((p) => p.id === "reverse-linked-list")!;

        it.concurrent.each(SOLVED)("answers $id", async ({ id, tests, examples, cases }) => {
            const tested = await check(language, withAnswer(starterOf(language, tests), answers[id]), tests, cases);
            expect(tested.compiler + tested.errors).toBe("");
            expect(tested.results).toEqual(right(cases));
            expect(tested.printed).toBe("");
        });

        it.concurrent.each(TO_COMPILE)("starts with a file that runs: $id", async ({ tests, cases }) => {
            const tested = await check(language, starterOf(language, tests), tests, cases);
            expect(tested).toMatchObject({ compiler: "", errors: "", code: 0, printed: "" });
            expect(tested.results.map((r) => "value" in r)).toEqual(cases.map(() => true));
        });

        it.concurrent.each(TYPES)("takes and gives back %s", async (type) => {
            const cases = echoCases(type);
            const tested = await check(language, withAnswer(starterOf(language, echo(type)), "\n        return value;"), echo(type), cases);
            expect(tested.compiler).toBe("");
            expect(tested.results).toEqual(right(cases));
        });

        it.concurrent("calls the methods of a class", async () => {
            const cases = [
                { args: [["Shelf", "put", "find", "names", "half"], [[2], ["a", [1, 2]], ["a"], [], [5]]], expected: [null, null, [1, 2], ["a"], 2.5] },
                { args: [["Shelf", "size", "half"], [[7], [], [-3]]], expected: [null, 7, -1.5] },
            ];
            const tests = classTests("Shelf", [{ name: "size", type: "int" }], [
                { name: "put", params: [{ name: "key", type: "string" }, { name: "values", type: "int[]" }], returns: null },
                { name: "find", params: [{ name: "key", type: "string" }], returns: "int[]" },
                { name: "names", params: [], returns: "string[]" },
                { name: "size", params: [], returns: "int" },
                { name: "half", params: [{ name: "value", type: "float" }], returns: "float" },
            ], cases);
            const empty = await check(language, starterOf(language, tests), tests, cases);
            expect(empty).toMatchObject({ compiler: "", errors: "", results: [{ value: [null, null, [], [], 0] }, { value: [null, 0, 0] }] });
            const solved = await check(language, language === "Java" ? `import java.util.*;
class Shelf {
    private final Map<String, int[]> all = new TreeMap<>();
    private final int size;
    public Shelf(int size) { this.size = size; }
    public void put(String key, int[] values) { all.put(key, values); }
    public int[] find(String key) { return all.get(key); }
    public List<String> names() { return new ArrayList<>(all.keySet()); }
    public int size() { return size; }
    public double half(double value) { return value / 2; }
}` : `#include <bits/stdc++.h>
using namespace std;
class Shelf {
    map<string, vector<int>> all;
    int count;
public:
    Shelf(int size) : count(size) {}
    void put(string key, vector<int>& values) { all[key] = values; }
    vector<int> find(string& key) { return all[key]; }
    vector<string> names() { vector<string> keys; for (auto& [key, _] : all) keys.push_back(key); return keys; }
    int size() { return count; }
    double half(double value) { return value / 2; }
};`, tests, cases);
            expect(solved.compiler + solved.errors).toBe("");
            expect(solved.results).toEqual(right(cases));
        });

        it.concurrent("looks at the changed input, or at what a second function makes of the first answer", async () => {
            const turn: ProblemTests = {
                name: "turn", params: [{ name: "grid", type: "int[][]" }], returns: "int[][]", inPlace: true,
                cases: [{ args: [[[1, 2], [3, 4]]], expected: [[3, 4], [1, 2]] }],
            };
            const code = `Solution {
    public${language === "Java" ? "" : ":"} void turn(${language === "Java" ? "int[][] grid" : "vector<vector<int>>& grid"}) {
        ${language === "Java" ? "int[] row = grid[0]; grid[0] = grid[1]; grid[1] = row;" : "swap(grid[0], grid[1]);"}
    }
}`;
            const top = language === "Java" ? "import java.util.*;\nclass " : "#include <bits/stdc++.h>\nusing namespace std;\nclass ";
            const pack: ProblemTests = {
                name: "pack", params: [{ name: "word", type: "string" }], returns: "string", then: "unpack",
                cases: [{ args: ["a b"], expected: "a b<>" }],
            };
            const [turned, packed, empty] = await Promise.all([
                check(language, `${top}${code};`, turn, turn.cases),
                check(language, `${top}Solution { ${language === "Java" ? `
                    public String pack(String word) { return word + "<"; }
                    public String unpack(String text) { return text + ">"; } }` : `public:
                    string pack(string word) { return word + "<"; }
                    string unpack(string& text) { return text + ">"; } };`}`, pack, pack.cases),
                check(language, starterOf(language, pack), pack, pack.cases),
            ]);
            expect([turned, packed, empty].map((r) => r.compiler + r.errors)).toEqual(["", "", ""]);
            expect(turned.results).toEqual(right(turn.cases));
            expect(packed.results).toEqual(right(pack.cases));
            expect(empty.results).toEqual([{ case: 0, value: "" }]);
        });

        it.concurrent("notices a copy that is not a copy", async () => {
            for (const id of ["clone-graph", "copy-list-with-random-pointer"]) {
                const { tests, cases } = PROBLEMS.find((p) => p.id === id)!;
                const same = withAnswer(starterOf(language, tests), `\n        return ${tests.params[0].name === "graph" ? "node" : "head"};`);
                const { results } = await check(language, same, tests, [cases[0], { args: [[]], expected: [] }]);
                expect(results).toEqual([{ case: 0, error: expect.stringContaining("The copy uses a node of the original.") }, { case: 1, value: [] }]);
            }
        });

        it.concurrent("shows wrong answers, errors and what the code printed", async () => {
            const print = language === "Java" ? "System.out.print" : "printf";
            const fail = language === "Java" ? "throw new IllegalStateException(\"no \\\"é\");" : "throw runtime_error(\"no \\\"\\303\\251\");";
            const size = language === "Java" ? "nums.length" : "nums.size()";
            const array = language === "Java" ? "new int[]" : "";
            const { results, printed, compiler } = await check(language, twoSum(`
                if (${size} == 2) { ${print}("a\\n"); return ${array}{1, 0}; }
                if (${size} == 3) { ${print}("no line end"); ${fail} }
                return ${array}{};`), two.tests, two.cases.slice(1, 4));
            expect(compiler).toBe("");
            expect(results).toEqual([
                { case: 0, error: `${language === "Java" ? "IllegalStateException" : "std::runtime_error"}: no "é` },
                { case: 1, value: [1, 0] },
                { case: 2, value: [] },
            ]);
            expect(printed).toBe("no line end\na\n");
        });

        it.concurrent("ends a list that goes round in a circle", async () => {
            const code = withAnswer(starterOf(language, list.tests), language === "Java"
                ? "\nif (head != null) head.next = head;\nreturn head;" : "\nif (head) head->next = head;\nreturn head;");
            const { results } = await check(language, code, list.tests, list.cases);
            expect(results).toHaveLength(list.cases.length);
            expect(results[0].value).toHaveLength(2000);
            expect(results[1].value).toEqual([]);
        });

        it.concurrent("names the right line when it does not compile", async () => {
            const code = twoSum("        int here = 1;\n        return nowhere;");
            const line = code.split("\n").findIndex((l) => l.includes("nowhere")) + 1;
            const { compiler } = await check(language, code, two.tests, two.cases);
            const file = language === "Java" ? "prog.java" : "prog.cc";
            expect(compiler).toContain(`${file}:${line}:`);
            // The quoted line, too
            expect(compiler).toMatch(/return nowhere;/);
            expect(compiler).not.toMatch(/tests:|RunTests/);

            const open = code.slice(0, code.trimEnd().lastIndexOf("}"));
            const missing = await check(language, open, two.tests, two.cases);
            expect(missing.compiler).toMatch(new RegExp(`${file}:\\d+:`));
            for (const [, at] of missing.compiler.matchAll(/prog\.\w+:(\d+):/g)) expect(Number(at)).toBeLessThanOrEqual(open.split("\n").length);
        });

        it.concurrent("says once that the function is missing", async () => {
            const { compiler } = await check(language, twoSum("return {};").replaceAll("twoSum", "other").replace("return {}", language === "Java" ? "return null" : "$&"), two.tests, two.cases);
            expect(compiler).toMatch(/twoSum/);
            expect(compiler.match(/error:/g)).toHaveLength(1);
        });

        (language === "C++" && !hasWatchdog ? it.skip : it.concurrent)("stops an endless loop", async () => {
            const started = Date.now();
            const isTwo = language === "Java" ? "nums.length == 2" : "nums.size() == 2";
            const print = language === "Java" ? "System.out.print(\"in\");" : "cout << \"in\";";
            const empty = language === "Java" ? "new int[0]" : "{}";
            const loop = language === "Java" ? "while (nums[0] == 1) {}" : "volatile bool on = true; while (on) {}";
            const { results, printed, code } = await check(language, twoSum(`if (${isTwo}) { ${print} ${loop} }\nreturn ${empty};`), two.tests, two.cases);
            expect(results).toEqual([{ case: 0, value: [] }, { case: 1, value: [] }, { case: 2, timeout: true }]);
            expect(printed).toBe("in\n");
            expect(code).toBe(0);
            expect(Date.now() - started).toBeGreaterThan(TEST_SECONDS * 1000 - 100);
        });

        it.concurrent("keeps the earlier answers when the program ends by itself", async () => {
            const { results } = await check(language, twoSum(language === "Java"
                ? "if (nums.length == 2) System.exit(3);\nreturn new int[0];" : "if (nums.size() == 2) *(volatile int*)0 = 1;\nreturn {};"), two.tests, two.cases);
            expect(results).toEqual([{ case: 0, value: [] }, { case: 1, value: [] }]);
        });
    });

    it.concurrent("takes other answer types and own classes in Java", async () => {
        const code = `package com.example;

import java.util.List;

public class App {
    interface Shape { int size(); }
    public static void main(String[] args) { System.out.println("not me"); }
}

public class Solution {
    public static List<Integer> twoSum(int[] nums, long target) throws Exception {
        if (nums.length == 2) return twoSum(nums, target);
        new Thread(() -> { while (true) {} }).start();
        return List.of(1, 2);
    }
    public static void main(String[] args) { App.main(args); }
}
`;
        const { results, printed, compiler } = await check("Java", code, two().tests, two().cases.slice(0, 3));
        expect(compiler).toBe("");
        expect(results).toEqual([{ case: 0, value: [1, 2] }, { case: 1, value: [1, 2] }, { case: 2, error: "StackOverflowError" }]);
        expect(printed).toBe("");
        const grids = await check("Java", "class Solution { int[][] levelOrder(TreeNode t) { return new int[][]{{1}, {}}; } }\nclass TreeNode { int val; TreeNode left, right; TreeNode(int v) { val = v; } }",
            DSA_TESTS["tree-level-order"], DSA_TESTS["tree-level-order"].cases.slice(0, 2));
        expect(grids.results).toEqual([{ case: 0, value: [[1], []] }, { case: 1, value: [[1], []] }]);
    });

    it.concurrent("takes other answer types and habits in C++", async () => {
        const code = `#include <bits/stdc++.h>
#define int long long
#define endl "\\n"
#define pb push_back
#define all(x) x.begin(), x.end()
#define f first
#define s second
using namespace std;
int count = 0;
struct Solution {
    static vector<int> twoSum(const vector<int>& nums, int target) {
        ios::sync_with_stdio(false);
        cin.tie(nullptr);
        cout << "seen " << nums.size();
        if (nums.size() == 2) throw 5;
        if (nums[0] == 5) { cout << endl << flush; printf("p"); fflush(stdout); }
        return {1LL << 40, 2};
    }
};
signed main() { cout << "not me"; }`;
        const { results, printed, compiler } = await check("C++", code, two().tests, two().cases.slice(0, 3));
        expect(compiler).toBe("");
        expect(results).toEqual([{ case: 0, value: [2 ** 40, 2] }, { case: 1, value: [2 ** 40, 2] }, { case: 2, error: "Threw a value of type int" }]);
        expect(printed.replace(/\n+/g, "\n")).toBe("seen 4\nseen 3\np\nseen 2\n");
    });

    const two = () => PROBLEMS[0];
});
