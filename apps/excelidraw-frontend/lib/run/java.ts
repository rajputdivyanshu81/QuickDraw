import type { Param, Signature, Value, ValueType } from "@/config/dsa-tests";
import { MAX_ANSWER_VALUES, TEST_SECONDS, type TestWriter } from "./types";

// Comments, texts and characters come first, so that nothing inside them counts as code
const TOKENS = new RegExp([
    String.raw`\/\/.*`,
    String.raw`\/\*[\s\S]*?(?:\*\/|$)`,
    String.raw`"""(?:\\[\s\S]|[^\\])*?"""`,
    String.raw`"(?:\\.|[^"\\\r\n])*"?`,
    String.raw`'(?:\\.|[^'\\\r\n])*'?`,
    String.raw`package\s+[\p{L}\p{N}_$]+(?:\s*\.\s*[\p{L}\p{N}_$]+)*\s*;`,
    String.raw`main(?=\s*\()`,
    String.raw`[\p{L}\p{N}_$]+`,
    "[{}]",
].join("|"), "gu");

function scan(code: string, change: (token: string, depth: number) => string) {
    let depth = 0;
    const text = code.replace(TOKENS, (token) => {
        if (token === "{") depth++;
        if (token === "}") depth--;
        return change(token, depth);
    });
    return { text, isOpen: depth > 0 };
}

/**
 * The service saves the file as prog.java. There a public class with another name does not compile,
 * and a class in a package is not found. Both words become spaces, so that everything keeps its place.
 */
export function plainJava(code: string): string {
    return scan(code, (token, depth) =>
        depth === 0 && (token === "public" || /^package\s/.test(token)) ? token.replace(/\S/g, " ") : token).text;
}

const TYPES: Record<ValueType, string> = {
    "int": "int", "float": "double", "bool": "boolean", "string": "String",
    "int[]": "int[]", "float[]": "double[]", "string[]": "String[]", "int[][]": "int[][]", "string[][]": "String[][]",
    "list": "ListNode", "list[]": "ListNode[]", "tree": "TreeNode",
};
const LISTS: Partial<Record<ValueType, string>> = { "int[][]": "List<List<Integer>>", "string[][]": "List<List<String>>" };
/** Lists are easier to fill, but who gets an array also gives one back. The tests take both. */
const returnType = ({ params, returns }: Signature) =>
    (params.some((p) => p.type === returns) ? undefined : LISTS[returns]) ?? TYPES[returns];

const PLACEHOLDERS: Record<ValueType, string> = {
    "int": "0", "float": "0.0", "bool": "false", "string": '""',
    "int[]": "new int[0]", "float[]": "new double[0]", "string[]": "new String[0]",
    "int[][]": "new ArrayList<>()", "string[][]": "new ArrayList<>()",
    "list": "null", "list[]": "new ListNode[0]", "tree": "null",
};

function quote(text: string): string {
    // Not \u000a: Java would read it as a real line end inside the quotes
    return `"${text.replace(/["\\]|[^ -~]/g, (c) => {
        const code = c.charCodeAt(0);
        if (c === '"' || c === "\\") return `\\${c}`;
        return code < 128 ? `\\${code.toString(8).padStart(3, "0")}` : `\\u${code.toString(16).padStart(4, "0")}`;
    })}"`;
}

const hasList = ({ params, returns }: Signature) => [returns, ...params.map((p) => p.type)].some((t) => t.startsWith("list"));
const hasTree = ({ params, returns }: Signature) => [returns, ...params.map((p) => p.type)].includes("tree");

/** With "new int[]" in front of an array only where Java asks for it */
function literal(value: Value, type: ValueType, isInner = false): string {
    if (typeof value === "string") return quote(value);
    if (!Array.isArray(value)) return String(value);
    if (type === "list") return `toList(${value.join(", ")})`;
    if (type === "tree") return `toTree(new Integer[]{${value.map(String).join(", ")}})`;
    const inner = value.map((v) => literal(v, type.slice(0, -2) as ValueType, true)).join(", ");
    return isInner ? `{${inner}}` : `new ${TYPES[type]}{${inner}}`;
}

const LIST_NODE = `
class ListNode {
    int val;
    ListNode next;
    ListNode() {}
    ListNode(int val) { this.val = val; }
    ListNode(int val, ListNode next) { this.val = val; this.next = next; }
}
`;

const TREE_NODE = `
class TreeNode {
    int val;
    TreeNode left;
    TreeNode right;
    TreeNode() {}
    TreeNode(int val) { this.val = val; }
    TreeNode(int val, TreeNode left, TreeNode right) { this.val = val; this.left = left; this.right = right; }
}
`;

const TO_LIST = `
    static ListNode toList(int... values) {
        ListNode start = new ListNode(0);
        ListNode last = start;
        for (int value : values) {
            last.next = new ListNode(value);
            last = last.next;
        }
        return start.next;
    }
`;

const TO_TREE = `
    static TreeNode toTree(Integer... values) {
        if (values.length == 0) return null;
        TreeNode root = new TreeNode(values[0]);
        java.util.Queue<TreeNode> parents = new java.util.ArrayDeque<>();
        parents.add(root);
        for (int i = 1; i < values.length; i += 2) {
            TreeNode parent = parents.remove();
            if (values[i] != null) {
                parent.left = new TreeNode(values[i]);
                parents.add(parent.left);
            }
            if (i + 1 < values.length && values[i + 1] != null) {
                parent.right = new TreeNode(values[i + 1]);
                parents.add(parent.right);
            }
        }
        return root;
    }
`;

const declare = (params: Param[]) => params.map((p) => `${TYPES[p.type]} ${p.name}`).join(", ");

function callBody({ name, params, inPlace, then, custom }: Signature): string {
    const names = params.map((p) => p.name).join(", ");
    if (custom) return custom.java.call;
    if (then) return `return new Solution().${then}(new Solution().${name}(${names}));`;
    if (inPlace) return `new Solution().${name}(${names});\n        return ${params[0].name};`;
    return `return new Solution().${name}(${names});`;
}

/** One line for each call, so that the compiler finds the right types. */
function callClass({ name, setup = [], methods = [] }: Signature, [operations, values]: Value[]): string {
    const lines = (operations as string[]).map((operation, i) => {
        const method = methods.find((m) => m.name === operation);
        const args = (values as Value[][])[i].map((arg, p) => literal(arg, (method?.params ?? setup)[p].type)).join(", ");
        if (!method) return `item = new ${name}(${args});\n        answers.add(null);`;
        return method.returns ? `answers.add(item.${operation}(${args}));` : `item.${operation}(${args});\n        answers.add(null);`;
    });
    return [`${name} item = null;`, "java.util.List<Object> answers = new java.util.ArrayList<>();", ...lines, "return answers;"].join("\n        ");
}

/** The answer is turned into text while the program runs, so int[] and List<Integer> are both fine. */
function testClass(name: string, tests: Signature, cases: { args: Value[] }[], mark: string): string {
    const isNode = tests.returns === "list" || tests.returns === "tree";
    const params = tests.params.map((p) => `${TYPES[p.type]} ${p.name}`).join(", ");
    return `
final class ${name} {
${tests.methods ? "" : `    private static Object call(${params}) throws Throwable {
        // The tests call your function here
        ${callBody(tests)}
    }
`}${cases.map(({ args }, i) => `
    private static Object case${i}() throws Throwable {
        ${tests.methods ? callClass(tests, args) : `return call(${args.map((arg, p) => literal(arg, tests.params[p].type)).join(", ")});`}
    }
`).join("")}
    private static Object run(int number) throws Throwable {
        switch (number) {
${cases.map((_, i) => `            case ${i}: return case${i}();\n`).join("")}            default: return null;
        }
    }
${tests.params.some((p) => p.type.startsWith("list")) ? TO_LIST : ""}${tests.params.some((p) => p.type === "tree") ? TO_TREE : ""}
    private static final java.io.OutputStream OUT = new java.io.FileOutputStream(java.io.FileDescriptor.out);
    private static volatile int lastPrinted = '\\n';
    private static int current = 0;

    private static final StringBuilder json = new StringBuilder();
    private static int values;
    private static int nodes;

    // Not written inside main: that class file would name main too, and the service could start it
    private static final class Printed extends java.io.OutputStream {
        public void write(int b) throws java.io.IOException {
            OUT.write(b);
            lastPrinted = b;
        }
        public void write(byte[] bytes, int from, int length) throws java.io.IOException {
            if (length == 0) return;
            OUT.write(bytes, from, length);
            lastPrinted = bytes[from + length - 1];
        }
    }

    public static void main(String[] args) throws Exception {
        System.setOut(new java.io.PrintStream(new Printed(), true, "UTF-8"));
        Thread watchdog = new Thread(() -> {
            try {
                Thread.sleep(${TEST_SECONDS * 1000});
            } catch (InterruptedException e) {
                return;
            }
            report("\\"timeout\\":true", true);
        });
        watchdog.setDaemon(true);
        watchdog.start();
        for (int i = 0; i < ${cases.length}; i++) {
            json.setLength(0);
            values = nodes = ${MAX_ANSWER_VALUES};
            try {
                json.append("\\"value\\":");
                write(run(i), true);
            } catch (Throwable e) {
                json.setLength(0);
                json.append("\\"error\\":");
                quote(e.toString().replaceFirst("^java\\\\.(lang|util)\\\\.", ""));
            }
            System.out.flush();
            report(json.toString(), false);
        }
        // Not a plain return, because a thread of the tested code could still run
        Runtime.getRuntime().halt(0);
    }

    private static synchronized void report(String result, boolean stop) {
        if (current < ${cases.length}) {
            String line = (lastPrinted == '\\n' ? "" : "\\n") + ${quote(mark)} + "{\\"case\\":" + current + "," + result + "}\\n";
            try {
                OUT.write(line.getBytes("UTF-8"));
            } catch (java.io.IOException e) {
                stop = true;
            }
            lastPrinted = '\\n';
            current++;
        }
        if (stop) Runtime.getRuntime().halt(0);
    }

    private static void write(Object value, boolean isAnswer) {
        if (value == null) {
            json.append(${tests.returns === "list[]" ? 'isAnswer ? "null" : "[]"' : isNode ? '"[]"' : tests.methods ? 'isAnswer ? "\\"null\\"" : "null"' : '"null"'});
        } else if (value instanceof java.util.Collection || value.getClass().isArray()${hasList(tests) ? " || value instanceof ListNode" : ""}${hasTree(tests) ? " || value instanceof TreeNode" : ""}) {
            nodes--;
            json.append('[');
            writeItems(value);
            json.append(']');
        } else {
            values--;
            boolean isPlain = value instanceof Boolean || value instanceof Number && Double.isFinite(((Number) value).doubleValue());
            if (isPlain) json.append(value);
            else quote(value.toString());
        }
    }

    /** Stops early, because a wrong list can go round in a circle. */
    private static boolean isFull() {
        return values <= 0 || nodes <= 0;
    }

    private static void writeItem(Object value) {
        if (json.charAt(json.length() - 1) != '[') json.append(',');
        write(value, false);
    }

    private static void writeItems(Object value) {
${hasList(tests) ? `        if (value instanceof ListNode) {
            for (ListNode node = (ListNode) value; node != null && !isFull(); node = node.next) writeItem(node.val);
            return;
        }
` : ""}${hasTree(tests) ? `        if (value instanceof TreeNode) {
            java.util.Queue<TreeNode> level = new java.util.LinkedList<>();
            level.add((TreeNode) value);
            int gaps = 0;
            while (!level.isEmpty() && !isFull()) {
                TreeNode node = level.remove();
                if (node == null) {
                    gaps++;
                    continue;
                }
                // Those after the last value are left out
                for (; gaps > 0; gaps--, values--) json.append(",null");
                writeItem(node.val);
                level.add(node.left);
                level.add(node.right);
            }
            return;
        }
` : ""}        if (value instanceof java.util.Collection) {
            for (Object item : (java.util.Collection<?>) value) {
                if (isFull()) return;
                writeItem(item);
            }
            return;
        }
        int length = java.lang.reflect.Array.getLength(value);
        for (int i = 0; i < length && !isFull(); i++) writeItem(java.lang.reflect.Array.get(value, i));
    }

    private static void quote(String text) {
        json.append('"');
        for (char c : text.toCharArray()) {
            if (c == '"' || c == '\\\\') json.append('\\\\').append(c);
            else if (c >= ' ' && c <= '~') json.append(c);
            else json.append('\\\\').append('u').append(String.format("%04x", (int) c));
        }
        json.append('"');
    }
}
`;
}

export const javaTests: TestWriter = {
    starter(tests) {
        const { name, params, returns, inPlace, then, methods, setup = [], custom } = tests;
        if (custom) return custom.java.starter;
        const method = (type: string | null, call: string, args: Param[], value: string, comment = "") =>
            `    public ${type === null ? "void " : type && `${type} `}${call}(${declare(args)}) {\n${comment && `        ${comment}\n`}${value ? `        return ${value};\n` : comment ? "" : "\n"}    }\n`;
        if (methods) {
            return `import java.util.*;\n\nclass ${name} {\n${[
                method("", name, setup, "", "// Write your code here"),
                ...methods.map((m) => method(m.returns && TYPES[m.returns], m.name, m.params, m.returns ? PLACEHOLDERS[m.returns] : "")),
            ].join("\n")}}\n`;
        }
        const answerType = returnType(tests);
        const value = answerType.endsWith("[][]") ? `new ${answerType.replace("[]", "[0]")}` : PLACEHOLDERS[returns];
        const comment = "// Write your answer here";
        const functions = then
            ? [method("String", name, params, '""', comment), method(answerType, then, [{ name: "text", type: "string" }], value)]
            : [method(inPlace ? null : answerType, name, params, inPlace ? "" : value, comment)];
        return `import java.util.*;
${hasList(tests) ? LIST_NODE : ""}${hasTree(tests) ? TREE_NODE : ""}
class Solution {
${functions.join("\n")}}
`;
    },

    program(code, tests, cases, mark) {
        // The service starts the first class with a main method, and that has to be the one of the tests.
        // Calls of main change too, so that they still find it.
        const { text, isOpen } = scan(plainJava(code), (token) => (token === "main" ? "mai_" : token));
        // Without its last bracket the file does not compile. Alone, the error names one of its own lines.
        if (isOpen) return text;
        let name = "RunTests";
        while (code.includes(name)) name += "_";
        return `${text}\n${testClass(name, tests, cases, mark)}`;
    },
};
