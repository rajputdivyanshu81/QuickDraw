import type { ProblemTests, TestCase, Value, ValueType } from "@/config/dsa-tests";
import { MAX_ANSWER_VALUES, type TestWriter } from "./types";

/** How a language writes what JSON writes in another way. `make` comes before the class of a node. */
interface Words {
    yes: string;
    no: string;
    nothing: string;
    make: string;
}

/** A value as code. Lists and trees become nested nodes, such as ListNode(3, ListNode(8)). */
export function literal(type: ValueType, value: Value, words: Words): string {
    if (Array.isArray(value)) {
        if (type === "list") {
            return value.reduceRight<string>(
                (next, val) => `${words.make}ListNode(${val}${next === words.nothing ? "" : `, ${next}`})`,
                words.nothing,
            );
        }
        if (type === "tree") return treeLiteral(value, words);
        const inner = type.slice(0, -2) as ValueType;
        return `[${value.map((one) => literal(inner, one, words)).join(", ")}]`;
    }
    if (value === null) return words.nothing;
    if (typeof value === "boolean") return value ? words.yes : words.no;
    return JSON.stringify(value);
}

function treeLiteral(values: Value[], words: Words): string {
    interface Node { val: Value; sides: (Node | null)[] }
    const nodes = values.map((val): Node | null => (val === null ? null : { val, sides: [] }));
    let next = 1;
    for (const node of nodes) {
        if (node) node.sides = [nodes[next++] ?? null, nodes[next++] ?? null];
    }
    const write = (node: Node | null): string => {
        if (!node) return words.nothing;
        const [left, right] = node.sides.map(write);
        const sides = right !== words.nothing ? [left, right] : left !== words.nothing ? [left] : [];
        return `${words.make}TreeNode(${[node.val, ...sides].join(", ")})`;
    };
    return write(nodes[0] ?? null);
}

const PYTHON_WORDS: Words = { yes: "True", no: "False", nothing: "None", make: "" };

const TYPES: Record<ValueType, string> = {
    int: "int",
    float: "float",
    bool: "bool",
    string: "str",
    "int[]": "list[int]",
    "float[]": "list[float]",
    "string[]": "list[str]",
    "int[][]": "list[list[int]]",
    "string[][]": "list[list[str]]",
    list: "ListNode | None",
    "list[]": "list[ListNode | None]",
    tree: "TreeNode | None",
};

const LIST_NODE = `class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next
`;

const TREE_NODE = `class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
`;

function placeholder(type: ValueType): string {
    if (type === "int") return "0";
    if (type === "float") return "0.0";
    if (type === "bool") return "False";
    if (type === "string") return '""';
    return type.endsWith("[]") ? "[]" : "None";
}

/** The lines that print an answer. A node by itself would print as an address. */
function printAnswer(type: ValueType, call: string): string[] {
    if (type === "list") {
        return ["values = []", `node = ${call}`, "while node:", "    values.append(node.val)", "    node = node.next", "print(values)"];
    }
    if (type === "list[]") {
        return [`for node in ${call}:`, "    values = []", "    while node:", "        values.append(node.val)", "        node = node.next", "    print(values)"];
    }
    if (type === "tree") {
        return [
            `nodes = [${call}]`,
            "for node in nodes:",
            "    if node:",
            "        nodes += [node.left, node.right]",
            "values = [node.val if node else None for node in nodes]",
            "while values and values[-1] is None:",
            "    values.pop()",
            "print(values)",
        ];
    }
    return [`print(${call})`];
}

/**
 * Runs the person's code as a module of its own, so that nothing it defines can get in the way
 * here. Its name is not __main__, so its own main part does not run.
 */
const RUNNER = String.raw`import contextlib
import json
import math
import sys
import types


class Node:
    pass


class Output:
    """Standard output that knows whether its last line has ended."""

    def __init__(self, stream):
        self.stream = stream
        self.open = False

    def write(self, text):
        count = self.stream.write(text)
        if text:
            self.open = not text.endswith("\n")
        return count

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def __getattr__(self, name):
        return getattr(self.stream, name)


def run_tests(code, name, params, returns, cases, mark, limit):
    compiled = compile(code, "main.py", "exec", dont_inherit=True)
    encode = json.JSONEncoder(separators=(",", ":")).encode
    module = types.ModuleType("tests")
    # dataclasses look their module up here
    sys.modules["tests"] = module
    space = module.__dict__
    output = Output(sys.stdout)
    room = limit

    def say(case, **result):
        if output.open:
            output.write("\n")
        output.write(mark + encode({"case": case, **result}) + "\n")
        output.flush()

    def describe(error):
        line = None
        trace = error.__traceback__
        while trace:
            frame = trace.tb_frame
            if frame.f_globals is space and frame.f_code.co_filename == "main.py":
                line = trace.tb_lineno
            trace = trace.tb_next
        try:
            message = str(error)[:limit]
        except Exception:
            message = ""
        text = type(error).__name__ + (": " + message if message else "")
        return text + (f" (line {line})" if line else "")

    def make(kind, value):
        kind = space.get(kind, Node)
        try:
            node = kind(value)
        except TypeError:
            # It may ask for every field
            node = kind.__new__(kind)
        node.val = value
        return node

    def build_list(values):
        head = None
        for value in reversed(values):
            node = make("ListNode", value)
            node.next = head
            head = node
        return head

    def build_tree(values):
        nodes = []
        for value in values:
            node = None
            if value is not None:
                node = make("TreeNode", value)
                node.left = node.right = None
            nodes.append(node)
        rest = iter(nodes[1:])
        for node in nodes:
            if node is not None:
                node.left = next(rest, None)
                node.right = next(rest, None)
        return nodes[0] if nodes else None

    def build(kind, value):
        if kind == "list":
            return build_list(value)
        if kind == "list[]":
            return [build_list(one) for one in value]
        if kind == "tree":
            return build_tree(value)
        return value

    def as_text(value):
        try:
            return repr(value)[:200]
        except Exception:
            return f"<{type(value).__name__}>"

    def take():
        nonlocal room
        room -= 1
        return room >= 0

    def plain(value, depth=0):
        if value is None or isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value[:limit]
        if isinstance(value, int) and abs(value) < 2 ** 53:
            return int(value)
        if isinstance(value, float) and math.isfinite(value):
            return value
        # A list can hold itself
        if isinstance(value, (list, tuple)) and depth < 5:
            values = []
            for one in value:
                if not take():
                    break
                values.append(plain(one, depth + 1))
            return values
        return as_text(value)

    def list_values(node):
        values = []
        while node is not None and take():
            if not hasattr(node, "val"):
                values.append("not a ListNode: " + as_text(node))
                break
            values.append(plain(node.val))
            node = node.next
        return values

    def tree_values(root):
        values = []
        nodes = [root]
        for node in nodes:
            if not take():
                break
            if node is None:
                values.append(None)
            elif not hasattr(node, "val"):
                values.append("not a TreeNode: " + as_text(node))
            else:
                values.append(plain(node.val))
                nodes += [node.left, node.right]
        while values and values[-1] is None:
            values.pop()
        return values

    def show(value):
        if returns == "list":
            return list_values(value)
        if returns == "tree":
            return tree_values(value)
        if returns == "list[]" and isinstance(value, (list, tuple)):
            values = []
            for one in value:
                if not take():
                    break
                values.append(list_values(one))
            return values
        return plain(value)

    with contextlib.redirect_stdout(output):
        problem = f"There is no function called {name}."
        try:
            exec(compiled, space)
        except SystemExit as error:
            # What stands above the exit can still be tested
            problem = describe(error)
        answer = space.get(name)
        for case, args in enumerate(cases):
            if not callable(answer):
                say(case, error=problem)
                continue
            room = limit
            try:
                value = show(answer(*map(build, params, args)))
            except BaseException as error:
                say(case, error=describe(error))
            else:
                say(case, value=value)
`;

export const pythonTests: TestWriter = {
    starter(tests: ProblemTests, example: TestCase): string {
        const used = [...tests.params.map((p) => p.type), tests.returns];
        const params = tests.params.map((p) => `${p.name}: ${TYPES[p.type]}`).join(", ");
        const args = example.args.map((arg, i) => literal(tests.params[i].type, arg, PYTHON_WORDS)).join(", ");
        return [
            ...(used.some((type) => type.startsWith("list")) ? [LIST_NODE] : []),
            ...(used.includes("tree") ? [TREE_NODE] : []),
            `def ${tests.name}(${params}) -> ${TYPES[tests.returns]}:
    # Write your answer here
    return ${placeholder(tests.returns)}
`,
            `if __name__ == "__main__":
${printAnswer(tests.returns, `${tests.name}(${args})`).map((line) => `    ${line}\n`).join("")}`,
        ].join("\n\n");
    },

    program(code: string, tests: ProblemTests, cases: TestCase[], mark: string): string {
        // A JSON text is also a Python text
        const text = JSON.stringify;
        return `${RUNNER}

run_tests(
    ${text(code)},
    ${text(tests.name)},
    ${text(tests.params.map((p) => p.type))},
    ${text(tests.returns)},
    json.loads(${text(text(cases.map((c) => c.args)))}),
    ${text(mark)},
    ${MAX_ANSWER_VALUES},
)
`;
    },
};
