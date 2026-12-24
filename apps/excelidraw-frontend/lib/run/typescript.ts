import type { ProblemTests, TestCase, ValueType } from "@/config/dsa-tests";
import { literal } from "./python";
import { MAX_ANSWER_VALUES, type TestWriter } from "./types";

const TYPES: Record<ValueType, string> = {
    int: "number",
    float: "number",
    bool: "boolean",
    string: "string",
    "int[]": "number[]",
    "float[]": "number[]",
    "string[]": "string[]",
    "int[][]": "number[][]",
    "string[][]": "string[][]",
    list: "ListNode | null",
    "list[]": "(ListNode | null)[]",
    tree: "TreeNode | null",
};

const LIST_NODE = `class ListNode {
    val: number;
    next: ListNode | null;

    constructor(val = 0, next: ListNode | null = null) {
        this.val = val;
        this.next = next;
    }
}
`;

const TREE_NODE = `class TreeNode {
    val: number;
    left: TreeNode | null;
    right: TreeNode | null;

    constructor(val = 0, left: TreeNode | null = null, right: TreeNode | null = null) {
        this.val = val;
        this.left = left;
        this.right = right;
    }
}
`;

function placeholder(type: ValueType): string {
    if (type === "int" || type === "float") return "0";
    if (type === "bool") return "false";
    if (type === "string") return '""';
    return type.endsWith("[]") ? "[]" : "null";
}

/** The lines that print an answer. A list or tree is easier to read as its values. */
function printAnswer(type: ValueType, call: string): string {
    if (type === "list") {
        return `const values: number[] = [];
for (let node = ${call}; node; node = node.next) {
    values.push(node.val);
}
console.log(values);
`;
    }
    if (type === "list[]") {
        return `for (let node of ${call}) {
    const values: number[] = [];
    for (; node; node = node.next) values.push(node.val);
    console.log(values);
}
`;
    }
    if (type === "tree") {
        return `const nodes = [${call}];
for (const node of nodes) {
    if (node) nodes.push(node.left, node.right);
}
const values = nodes.map((node) => (node ? node.val : null));
while (values.length && values[values.length - 1] === null) values.pop();
console.log(values);
`;
    }
    return `console.log(${call});
`;
}

/** Text, comments and patterns come first, so that the word is only found in real code. */
const EXPORTS = new RegExp([
    /\/\/.*|\/\*[\s\S]*?\*\//,
    /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/,
    /(?:[(,=>:[!&|?{};]|\breturn\b)\s*\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//,
    /\b(export(?:\s+type)?\s*\{[^}]*\}|export\s+default\b|export(?=\s+(?:async|function|const|let|var|class|abstract|enum|interface|type|declare|namespace)\b))/,
].map((part) => part.source).join("|"), "g");

/**
 * The code runs inside a function, where export is not allowed. Spaces take its place, so that
 * everything else stays where it was.
 */
export function removeExports(code: string): string {
    return code.replace(EXPORTS, (all: string, found?: string) => (found ? all.replace(/[^\r\n]/g, " ") : all));
}

/**
 * Plain JavaScript that goes behind the person's code, in the same function. They may have their
 * own JSON or String there, so the real ones come from globalThis. What it needs of their code
 * comes in as arguments, so that no name here can hide one of theirs.
 */
const RUNNER = `async (name, answer, List, Tree, print, params, returns, cases, mark, limit) => {
    const { ArrayBuffer, Array, JSON, Map, Number, Object, Set, String } = globalThis;
    let room = limit;
    const take = () => room-- > 0;

    const buildList = (values) =>
        values.reduceRight((next, val) => Object.assign(new List(val), { val, next }), null);
    const buildTree = (values) => {
        const nodes = values.map((val) =>
            val === null ? null : Object.assign(new Tree(val), { val, left: null, right: null }));
        let next = 1;
        for (const node of nodes) {
            if (node) {
                node.left = nodes[next++] ?? null;
                node.right = nodes[next++] ?? null;
            }
        }
        return nodes[0] ?? null;
    };
    const build = (type, value) =>
        type === "list" ? buildList(value)
        : type === "list[]" ? value.map(buildList)
        : type === "tree" ? buildTree(value)
        : value;

    const asText = (value) => {
        if (typeof value === "bigint") return value + "n";
        if (value === null || typeof value !== "object") return String(value).slice(0, 200);
        const kind = value.constructor?.name ?? "Object";
        try {
            const many = value instanceof Map || value instanceof Set || ArrayBuffer.isView(value);
            const inside = JSON.stringify(many ? Array.from(value) : value);
            return (kind === "Object" || kind === "Array" ? inside : kind + " " + inside).slice(0, 200);
        } catch {
            return kind;
        }
    };
    const plain = (value, depth = 0) => {
        if (value === null || typeof value === "boolean" || Number.isFinite(value)) return value;
        if (typeof value === "string") return value.slice(0, limit);
        // An array can hold itself
        if (!Array.isArray(value) || depth >= 5) return asText(value);
        const values = [];
        for (let i = 0; i < value.length && take(); i++) values.push(plain(value[i], depth + 1));
        return values;
    };
    const isNode = (value) => typeof value === "object" && "val" in value;
    const listValues = (head) => {
        const values = [];
        for (let node = head; node !== null && node !== undefined && take(); node = node.next) {
            if (!isNode(node)) {
                values.push("not a ListNode: " + asText(node));
                break;
            }
            values.push(plain(node.val));
        }
        return values;
    };
    const treeValues = (root) => {
        const values = [];
        const nodes = [root];
        for (const node of nodes) {
            if (!take()) break;
            if (node === null || node === undefined) values.push(null);
            else if (!isNode(node)) values.push("not a TreeNode: " + asText(node));
            else {
                values.push(plain(node.val));
                nodes.push(node.left, node.right);
            }
        }
        while (values.length && values[values.length - 1] === null) values.pop();
        return values;
    };
    const show = (value) => {
        // No return at all is not the same as an empty list
        if (value === undefined) return "undefined";
        if (returns === "list") return listValues(value);
        if (returns === "tree") return treeValues(value);
        if (returns !== "list[]" || !Array.isArray(value)) return plain(value);
        const values = [];
        for (let i = 0; i < value.length && take(); i++) values.push(listValues(value[i]));
        return values;
    };
    const describe = (error) =>
        typeof error?.message === "string"
            ? (error.name + (error.message && ": " + error.message)).slice(0, limit)
            : asText(error);

    for (let i = 0; i < cases.length; i++) {
        let result;
        room = limit;
        if (!answer) result = { error: "There is no function called " + name + "." };
        else {
            try {
                const args = cases[i].map((arg, at) => build(params[at], arg));
                result = { value: show(await answer(...args)) };
            } catch (error) {
                result = { error: describe(error) };
            }
        }
        print(mark + JSON.stringify({ case: i, ...result }));
    }
}`;

export const typescriptTests: TestWriter = {
    starter(tests: ProblemTests, example: TestCase): string {
        const words = { yes: "true", no: "false", nothing: "null", make: "new " };
        const used = [...tests.params.map((p) => p.type), tests.returns];
        const params = tests.params.map((p) => `${p.name}: ${TYPES[p.type]}`).join(", ");
        const args = example.args.map((arg, i) => literal(tests.params[i].type, arg, words)).join(", ");
        return [
            ...(used.some((type) => type.startsWith("list")) ? [LIST_NODE] : []),
            ...(used.includes("tree") ? [TREE_NODE] : []),
            `function ${tests.name}(${params}): ${TYPES[tests.returns]} {
    // Write your answer here
    return ${placeholder(tests.returns)};
}
`,
            printAnswer(tests.returns, `${tests.name}(${args})`),
        ].join("\n");
    },

    program(code: string, tests: ProblemTests, cases: TestCase[], mark: string): string {
        const own = (name: string, other: string) => `typeof ${name} === "function" ? ${name} : ${other}`;
        // The new line ends a comment and the semicolon a statement that the person left open
        return `${removeExports(code)}
;await (${RUNNER})(
    ${JSON.stringify(tests.name)},
    ${own(tests.name, "null")},
    ${own("ListNode", "class {}")},
    ${own("TreeNode", "class {}")},
    console.log.bind(console),
    ${JSON.stringify(tests.params.map((p) => p.type))},
    ${JSON.stringify(tests.returns)},
    ${JSON.stringify(cases.map((c) => c.args))},
    ${JSON.stringify(mark)},
    ${MAX_ANSWER_VALUES},
);
`;
    },
};
