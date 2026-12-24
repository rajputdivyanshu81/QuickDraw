import type { Param, ProblemTests, ValueType } from "@/config/dsa-tests";
import { MAX_ANSWER_VALUES, type OwnCase, type TestWriter } from "./types";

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


def run_tests(code, names, call, params, returns, cases, mark, limit):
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
        problem = None
        try:
            exec(compiled, space)
        except SystemExit as error:
            # What stands above the exit can still be tested
            problem = describe(error)

        def find(name):
            solution = space.get("Solution")
            if isinstance(solution, type) and hasattr(solution, name):
                return getattr(solution(), name)
            return space.get(name)

        def is_missing(name):
            solution = space.get("Solution")
            return not callable(getattr(solution, name, None)) and not callable(space.get(name))

        missing = [name for name in names if is_missing(name)]
        tools = {"find": find}
        exec(call, tools)
        for case, args in enumerate(cases):
            if missing:
                say(case, error=problem or f"There is no {'class' if missing[0][0].isupper() else 'function'} called {missing[0]}.")
                continue
            room = limit
            try:
                value = show(tools["call"](*map(build, params, args)))
            except BaseException as error:
                say(case, error=describe(error))
            else:
                say(case, value=value)
`;

const list = (params: Param[]) => params.map((p) => `, ${p.name}: ${TYPES[p.type]}`).join("");

function method(name: string, params: Param[], returns: ValueType | null, comment = ""): string {
    return `    def ${name}(self${list(params)})${name === "__init__" ? "" : ` -> ${returns ? TYPES[returns] : "None"}`}:
${comment}        ${returns ? `return ${placeholder(returns)}` : "pass"}
`;
}

/** A function called call, which gives the arguments of a case to the person's code. `find` gives a function or class of theirs. */
function caller({ name, params, inPlace, then, methods, custom }: ProblemTests): string {
    const text = JSON.stringify;
    if (custom) return `def call(${params.map((p) => p.name).join(", ")}):\n${custom.python.call.replace(/^(?=.)/gm, "    ")}\n`;
    if (then) return `def call(*args):\n    return find(${text(then)})(find(${text(name)})(*args))\n`;
    if (inPlace) return `def call(first, *others):\n    find(${text(name)})(first, *others)\n    return first\n`;
    if (!methods) return `def call(*args):\n    return find(${text(name)})(*args)\n`;
    return `def call(operations, values):
    item = None
    answers = []
    for name, args in zip(operations, values):
        if name == ${text(name)}:
            item = find(name)(*args)
            answers.append(None)
            continue
        answer = getattr(item, name)(*args)
        if name in ${text(methods.filter((m) => !m.returns).map((m) => m.name))}:
            answer = None
        # The class could change its own list later
        answers.append(list(answer) if isinstance(answer, (list, tuple)) else answer)
    return answers
`;
}

export const pythonTests: TestWriter = {
    starter(tests: ProblemTests): string {
        const { name, params, returns, inPlace, then, methods, setup = [], custom } = tests;
        if (custom) return custom.python.starter;
        if (methods) {
            return [
                `class ${name}:\n${method("__init__", setup, null, "        # Write your code here\n")}`,
                ...methods.map((m) => method(m.name, m.params, m.returns)),
            ].join("\n");
        }
        const used = [...params.map((p) => p.type), returns];
        const comment = "        # Write your answer here\n";
        const functions = then
            ? [method(name, params, "string", comment), method(then, [{ name: "text", type: "string" }], returns)]
            : [method(name, params, inPlace ? null : returns, comment)];
        return [
            ...(used.some((type) => type.startsWith("list")) ? [LIST_NODE] : []),
            ...(used.includes("tree") ? [TREE_NODE] : []),
            `class Solution:\n${functions.join("\n")}`,
        ].join("\n\n");
    },

    program(code: string, tests: ProblemTests, cases: OwnCase[], mark: string): string {
        // A JSON text is also a Python text
        const text = JSON.stringify;
        return `${RUNNER}

run_tests(
    ${text(code)},
    ${text([tests.name, ...(tests.then ? [tests.then] : [])])},
    ${text(caller(tests))},
    ${text(tests.params.map((p) => p.type))},
    ${text(tests.returns)},
    json.loads(${text(text(cases.map((c) => c.args)))}),
    ${text(mark)},
    ${MAX_ANSWER_VALUES},
)
`;
    },
};
