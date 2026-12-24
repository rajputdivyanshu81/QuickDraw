import type { Param, ProblemTests, ValueType } from "@/config/dsa-tests";
import { MAX_ANSWER_VALUES, type OwnCase, type TestWriter } from "./types";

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
const RUNNER = `async (missing, call, List, Tree, print, params, returns, cases, mark, limit) => {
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
        if (missing) result = { error: "There is no " + missing + "." };
        else {
            try {
                const args = cases[i].map((arg, at) => build(params[at], arg));
                result = { value: show(await call(...args)) };
            } catch (error) {
                result = { error: describe(error) };
            }
        }
        print(mark + JSON.stringify({ case: i, ...result }));
    }
}`;

const list = (params: Param[]) => params.map((p) => `${p.name}: ${TYPES[p.type]}`).join(", ");

const body = (returns: ValueType | null, indent: string, comment = "") =>
    ` {\n${comment && `${indent}    ${comment}\n`}${returns ? `${indent}    return ${placeholder(returns)};\n` : comment ? "" : "\n"}${indent}}\n`;

const written = (name: string, params: Param[], returns: ValueType | null, comment?: string) =>
    `function ${name}(${list(params)}): ${returns ? TYPES[returns] : "void"}${body(returns, "", comment)}`;

/** Gives the arguments of a case to the person's code. It stands behind that code, where it can see all names. */
function caller({ name, params, inPlace, then, methods, custom }: ProblemTests): string {
    if (custom) return `(${params.map((p) => p.name).join(", ")}) => {\n${custom.typescript.call}\n}`;
    if (then) return `(...args) => ${then}(${name}(...args))`;
    if (inPlace) return `(first, ...others) => { ${name}(first, ...others); return first; }`;
    if (!methods) return `(...args) => ${name}(...args)`;
    return `(operations, values) => {
        let item;
        return operations.map((name, at) => {
            if (name === ${JSON.stringify(name)}) {
                item = new ${name}(...values[at]);
                return null;
            }
            const answer = item[name](...values[at]);
            if (${JSON.stringify(methods.filter((m) => !m.returns).map((m) => m.name))}.includes(name)) return null;
            // The class could change its own array later
            return answer instanceof globalThis.Array ? [...answer] : answer;
        });
    }`;
}

export const typescriptTests: TestWriter = {
    starter(tests: ProblemTests): string {
        const { name, params, returns, inPlace, then, methods, setup = [], custom } = tests;
        if (custom) return custom.typescript.starter;
        if (methods) {
            return `class ${name} {\n${[
                `    constructor(${list(setup)})${body(null, "    ", "// Write your code here")}`,
                ...methods.map((m) => `    ${m.name}(${list(m.params)}): ${m.returns ? TYPES[m.returns] : "void"}${body(m.returns, "    ")}`),
            ].join("\n")}}\n`;
        }
        const used = [...params.map((p) => p.type), returns];
        const comment = "// Write your answer here";
        return [
            ...(used.some((type) => type.startsWith("list")) ? [LIST_NODE] : []),
            ...(used.includes("tree") ? [TREE_NODE] : []),
            ...(then
                ? [written(name, params, "string", comment), written(then, [{ name: "text", type: "string" }], returns)]
                : [written(name, params, inPlace ? null : returns, comment)]),
        ].join("\n");
    },

    program(code: string, tests: ProblemTests, cases: OwnCase[], mark: string): string {
        const own = (name: string, other: string) => `typeof ${name} === "function" ? ${name} : ${other}`;
        const missing = [tests.name, ...(tests.then ? [tests.then] : [])]
            .map((name) => `typeof ${name} !== "function" ? ${JSON.stringify(`${tests.methods ? "class" : "function"} called ${name}`)} : `).join("");
        // The new line ends a comment and the semicolon a statement that the person left open
        return `${removeExports(code)}
;await (${RUNNER})(
    ${missing}"",
    ${caller(tests)},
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
