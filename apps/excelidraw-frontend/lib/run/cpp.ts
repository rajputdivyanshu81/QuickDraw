import type { Signature, Value, ValueType } from "@/config/dsa-tests";
import { MAX_ANSWER_VALUES, TEST_SECONDS, type TestWriter } from "./types";

// Comments and texts come first, so that nothing inside them counts as code
const TOKENS = new RegExp([
    String.raw`\/\/(?:\\\r?\n|.)*`,
    String.raw`\/\*[\s\S]*?(?:\*\/|$)`,
    String.raw`\b(?:u8|[uUL])?R"([^\s()\\"]*)\([\s\S]*?\)\1"`,
    String.raw`"(?:\\[\s\S]|[^"\\\r\n])*"?`,
    // Before the characters, because of numbers like 1'000
    String.raw`\w+(?:'\w+)*`,
    String.raw`'(?:\\.|[^'\\\r\n])*'?`,
    "[{}]",
].join("|"), "g");

function scan(code: string) {
    let depth = 0;
    let hasMain = false;
    for (const { 0: token, index } of code.matchAll(TOKENS)) {
        if (token === "{") depth++;
        else if (token === "}") depth--;
        else if (token === "main" && depth === 0 && /^\s*\(/.test(code.slice(index + 4, index + 40))) hasMain = true;
    }
    return { isOpen: depth > 0, hasMain };
}

const TYPES: Record<ValueType, string> = {
    "int": "int", "float": "double", "bool": "bool", "string": "string",
    "int[]": "vector<int>", "float[]": "vector<double>", "string[]": "vector<string>",
    "int[][]": "vector<vector<int>>", "string[][]": "vector<vector<string>>",
    "list": "ListNode*", "list[]": "vector<ListNode*>", "tree": "TreeNode*",
};

const PLACEHOLDERS: Partial<Record<ValueType, string>> = {
    "int": "0", "float": "0.0", "bool": "false", "string": '""', "list": "nullptr", "tree": "nullptr",
};

const isList = (type: ValueType) => type.startsWith("list");
const usedTypes = ({ params, returns }: Signature) => [returns, ...params.map((p) => p.type)];

/** Written byte by byte, so that it does not depend on the character set of the compiler */
function quote(text: string): { text: string; length: number } {
    const bytes = [...new TextEncoder().encode(text)];
    const parts = bytes.map((byte) => {
        const c = String.fromCharCode(byte);
        // Two question marks could begin a trigraph
        if (c === '"' || c === "\\" || c === "?") return `\\${c}`;
        return c >= " " && c <= "~" ? c : `\\${byte.toString(8).padStart(3, "0")}`;
    });
    return { text: `"${parts.join("")}"`, length: bytes.length };
}

const int = (value: Value) => (value === -2147483648 ? "(-2147483647 - 1)" : String(value));

/** The value of a variable in the starter */
function shortLiteral(value: Value, type: ValueType): string {
    if (type === "string") return quote(String(value)).text;
    if (!Array.isArray(value)) return int(value);
    const inner = value.map((v) => shortLiteral(v, type === "tree" || type === "list" ? "int" : type.slice(0, -2) as ValueType)).join(", ");
    if (type === "tree") return `toTree({${inner}})`;
    return type === "list" ? `toList({${inner}})` : `{${inner}}`;
}

/** Names the type at every level, because short forms like {{"a", "b"}} can mean something else */
function literal(value: Value, type: ValueType): string {
    if (type === "string") {
        const { text, length } = quote(String(value));
        return `std::string(${text}, ${length})`;
    }
    if (!Array.isArray(value)) return int(value);
    if (type === "list") return `to_list<ListNode>({${value.map(int).join(", ")}})`;
    if (type === "tree") return `to_tree<TreeNode>({${value.map((v) => (v === null ? "nullptr" : int(v))).join(", ")}})`;
    return `${fullType(type)}{${value.map((v) => literal(v, type.slice(0, -2) as ValueType)).join(", ")}}`;
}

const fullType = (type: ValueType) => TYPES[type].replace(/string|vector/g, "std::$&");

const LIST_NODE = `
struct ListNode {
    int val;
    ListNode* next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode* next) : val(x), next(next) {}
};
`;

const TREE_NODE = `
struct TreeNode {
    int val;
    TreeNode* left;
    TreeNode* right;
    TreeNode() : val(0), left(nullptr), right(nullptr) {}
    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
    TreeNode(int x, TreeNode* left, TreeNode* right) : val(x), left(left), right(right) {}
};
`;

const TO_LIST = `
ListNode* toList(const vector<int>& values) {
    ListNode start;
    ListNode* last = &start;
    for (int value : values) {
        last->next = new ListNode(value);
        last = last->next;
    }
    return start.next;
}
`;

const TO_TREE = `
// Stands for a missing child
const int null = INT_MIN;

TreeNode* toTree(const vector<int>& values) {
    if (values.empty()) return nullptr;
    TreeNode* root = new TreeNode(values[0]);
    queue<TreeNode*> parents;
    parents.push(root);
    for (size_t i = 1; i < values.size(); i += 2) {
        TreeNode* parent = parents.front();
        parents.pop();
        if (values[i] != null) {
            parent->left = new TreeNode(values[i]);
            parents.push(parent->left);
        }
        if (i + 1 < values.size() && values[i + 1] != null) {
            parent->right = new TreeNode(values[i + 1]);
            parents.push(parent->right);
        }
    }
    return root;
}
`;

const PRINT_VECTOR = `
template <class T>
void print(const vector<T>& values) {
    cout << "[";
    for (size_t i = 0; i < values.size(); i++) {
        if (i > 0) cout << ", ";
        print(values[i]);
    }
    cout << "]";
}
`;

const PRINT_LIST = `
void print(ListNode* node) {
    cout << "[";
    for (; node; node = node->next) cout << node->val << (node->next ? ", " : "");
    cout << "]";
}
`;

const PRINT_TREE = `
void print(TreeNode* root) {
    vector<TreeNode*> nodes = {root};
    for (size_t i = 0; i < nodes.size(); i++) {
        if (!nodes[i]) continue;
        nodes.push_back(nodes[i]->left);
        nodes.push_back(nodes[i]->right);
    }
    while (!nodes.empty() && !nodes.back()) nodes.pop_back();
    cout << "[";
    for (size_t i = 0; i < nodes.size(); i++) {
        if (i > 0) cout << ", ";
        if (nodes[i]) cout << nodes[i]->val;
        else cout << "null";
    }
    cout << "]";
}
`;

function printers(type: ValueType): string {
    if (type === "tree") return PRINT_TREE;
    const value = isList(type) ? PRINT_LIST : `\nvoid print(${type.startsWith("string") ? "const string&" : type.startsWith("float") ? "double" : "int"} value) {\n    cout << value;\n}\n`;
    return type.endsWith("[]") ? value + PRINT_VECTOR : value;
}

/**
 * All of it stands behind the person's code, because a compiler quotes the lines of the file as it
 * is, and lines added in front would make it quote the wrong ones.
 */
function runtime(mark: string): string {
    return `
#line 1 "tests"
#pragma push_macro("int")
#undef int
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cxxabi.h>
#include <exception>
#include <initializer_list>
#include <iostream>
#include <sstream>
#include <string>
#include <type_traits>
#include <typeinfo>
#include <vector>
#ifndef _WIN32
#include <unistd.h>
#endif
#ifdef __GLIBC__
#include <stdio_ext.h>
#endif

namespace run_tests {

const char* const mark = ${quote(mark).text};

// Our own, so that the last printed character can be read from it
char printed[1 << 16];
char last_printed = '\\n';
char timeout_line[300];

void note_last_printed() {
#ifdef __GLIBC__
    std::size_t waiting = __fpending(stdout);
#else
    std::size_t waiting = 0;
#endif
    if (waiting > 0) last_printed = printed[waiting - 1];
    // Already gone, so nobody knows how it ended
    else if (printed[0]) last_printed = '?';
}

void send_printed() {
    note_last_printed();
    std::fflush(stdout);
    printed[0] = 0;
}

struct ToStdout : std::streambuf {
    int overflow(int letter) override { return letter == EOF ? 0 : std::putchar(letter); }
    std::streamsize xsputn(const char* text, std::streamsize length) override {
        return (std::streamsize)std::fwrite(text, 1, (std::size_t)length, stdout);
    }
    int sync() override {
        send_printed();
        return 0;
    }
};

struct Json {
    std::string text;
    int values = ${MAX_ANSWER_VALUES};
    int nodes = ${MAX_ANSWER_VALUES};

    // Stops early, because a wrong list can go round in a circle
    bool is_full() const { return values <= 0 || nodes <= 0; }

    void open() {
        nodes--;
        text += '[';
    }
    template <class Item> void item(const Item& value) {
        if (text.back() != '[') text += ',';
        put(value);
    }

    void put(bool value) {
        values--;
        text += value ? "true" : "false";
    }
    template <class Number> typename std::enable_if<std::is_arithmetic<Number>::value>::type put(Number value) {
        values--;
        std::ostringstream digits;
        digits.precision(17);
        digits << +value;
        // Not for inf and nan, which JSON does not know
        text += value - value == 0 ? digits.str() : "null";
    }
    void put(const char* value) { put(std::string(value)); }
    void put(const std::string& value) {
        values--;
        text += '"';
        for (std::size_t at = 0; at < value.size();) put_letter(value, at);
        text += '"';
    }

    template <class Items> auto put(const Items& items) -> decltype(items.begin(), void()) {
        open();
        for (const auto& value : items) {
            if (is_full()) break;
            item(value);
        }
        text += ']';
    }
    template <class Node> auto put(const Node* node) -> decltype(node->next, void()) {
        open();
        for (; node && !is_full(); node = node->next) item(node->val);
        text += ']';
    }
    template <class Node> auto put(const Node* root) -> decltype(root->left, void()) {
        open();
        std::vector<const Node*> level(1, root);
        int gaps = 0;
        for (std::size_t at = 0; at < level.size() && !is_full(); at++) {
            const Node* node = level[at];
            if (!node) {
                gaps++;
                continue;
            }
            // Those after the last value are left out
            for (; gaps > 0; gaps--, values--) text += ",null";
            item(node->val);
            level.push_back(node->left);
            level.push_back(node->right);
        }
        text += ']';
    }

private:
    void put_unit(unsigned unit) {
        char escaped[16];
        std::snprintf(escaped, sizeof escaped, "\\\\u%04x", unit);
        text += escaped;
    }
    /** Reads one UTF-8 character. A cut one becomes U+FFFD. */
    void put_letter(const std::string& value, std::size_t& at) {
        unsigned char first = (unsigned char)value[at++];
        if (first < 128) {
            if (first == '"' || first == '\\\\') text += '\\\\';
            if (first < 32 || first == 127) put_unit(first);
            else text += (char)first;
            return;
        }
        int more = first >= 0xF0 && first < 0xF5 ? 3 : first >= 0xE0 && first < 0xF0 ? 2 : first >= 0xC2 && first < 0xE0 ? 1 : 0;
        unsigned letter = more == 3 ? first & 7 : more == 2 ? first & 15 : first & 31;
        std::size_t next = at;
        for (int i = 0; i < more; i++, next++) {
            if (next >= value.size() || ((unsigned char)value[next] & 0xC0) != 0x80) return put_unit(0xFFFD);
            letter = letter << 6 | ((unsigned char)value[next] & 0x3F);
        }
        bool is_wrong = more == 0 || (more == 2 && letter < 0x800) || (more == 3 && (letter < 0x10000 || letter > 0x10FFFF))
            || (letter >= 0xD800 && letter < 0xE000);
        if (is_wrong) return put_unit(0xFFFD);
        at = next;
        if (letter < 0x10000) return put_unit(letter);
        put_unit(0xD800 + ((letter - 0x10000) >> 10));
        put_unit(0xDC00 + ((letter - 0x10000) & 0x3FF));
    }
};

template <class Node> Node* to_list(std::initializer_list<int> values) {
    Node* start = nullptr;
    Node* last = nullptr;
    for (int value : values) {
        Node* node = new Node(value);
        if (last) last->next = node;
        else start = node;
        last = node;
    }
    return start;
}

struct Child {
    bool exists;
    int val;
    Child(int value) : exists(true), val(value) {}
    Child(std::nullptr_t) : exists(false), val(0) {}
};

template <class Node> Node* to_tree(std::initializer_list<Child> values) {
    std::vector<Node*> parents;
    std::size_t at = 0;
    for (const Child& child : values) {
        Node* node = child.exists ? new Node(child.val) : nullptr;
        // The places 1 and 2 belong to parent 0, the places 3 and 4 to parent 1
        if (at % 2 == 1) parents[at / 2]->left = node;
        else if (at > 0) parents[at / 2 - 1]->right = node;
        if (node) parents.push_back(node);
        at++;
    }
    return parents.empty() ? nullptr : parents[0];
}

std::string type_name(const std::type_info& type) {
    int status = 0;
    char* readable = abi::__cxa_demangle(type.name(), nullptr, nullptr, &status);
    std::string name = readable ? readable : type.name();
    std::free(readable);
    return name;
}

#ifndef _WIN32
void send(const char* text, std::size_t length) {
    if (::write(1, text, length) < 0) ::_exit(0);
}

/** Can interrupt anything, so it may only use write and _exit. */
void stop_late(int) {
    note_last_printed();
    #ifdef __GLIBC__
    send(printed, __fpending(stdout));
    #endif
    if (last_printed != '\\n') send("\\n", 1);
    send(timeout_line, std::strlen(timeout_line));
    ::_exit(0);
}
#endif

void allow_stop(bool is_allowed) {
#ifndef _WIN32
    sigset_t signals;
    sigemptyset(&signals);
    sigaddset(&signals, SIGALRM);
    sigprocmask(is_allowed ? SIG_UNBLOCK : SIG_BLOCK, &signals, nullptr);
#else
    (void)is_allowed;
#endif
}

void run_all(void (*const cases[])(Json&), int count) {
    std::cout.flush();
    std::fflush(stdout);
    std::setvbuf(stdout, printed, _IOFBF, sizeof printed);
    ToStdout to_stdout;
    allow_stop(false);
#ifndef _WIN32
    std::signal(SIGALRM, stop_late);
    ::alarm(${TEST_SECONDS});
#endif
    for (int number = 0; number < count; number++) {
        std::snprintf(timeout_line, sizeof timeout_line, "%s{\\"case\\":%d,\\"timeout\\":true}\\n", mark, number);
        std::cout.rdbuf(&to_stdout);
        std::cout.clear();
        allow_stop(true);
        Json value, error;
        bool has_failed = true;
        try {
            cases[number](value);
            has_failed = false;
        } catch (const std::exception& e) {
            std::string name = type_name(typeid(e)), message = e.what();
            error.put(message.empty() || message == name ? name : name + ": " + message);
        } catch (const std::string& message) {
            error.put(message);
        } catch (const char* message) {
            error.put(message);
        } catch (...) {
            const std::type_info* type = abi::__cxa_current_exception_type();
            error.put("Threw a value of type " + (type ? type_name(*type) : std::string("unknown")));
        }
        allow_stop(false);
        std::cout.flush();
        // Happens when the code called sync_with_stdio(false). Then its text took another way.
        if (std::cout.rdbuf() != &to_stdout) last_printed = '?';
        send_printed();
        std::printf("%s%s{\\"case\\":%d,\\"%s\\":%s}\\n", last_printed == '\\n' ? "" : "\\n", mark, number,
            has_failed ? "error" : "value", (has_failed ? error : value).text.c_str());
        std::fflush(stdout);
        printed[0] = 0;
        last_printed = '\\n';
    }
    // Before main, which is the person's own
    std::_Exit(0);
}

}
#pragma pop_macro("int")
`;
}

function testCases({ name, params }: Signature, cases: { args: Value[] }[]): string {
    return `
namespace run_tests {

void call(Json& answer${params.map((p) => `, ${fullType(p.type)}& ${p.name}`).join("")}) {
    answer.put(Solution().${name}(${params.map((p) => p.name).join(", ")}));
}
${cases.map(({ args }, i) => `
void case_${i}(Json& answer) {
${args.map((arg, p) => `    ${fullType(params[p].type)} ${params[p].name} = ${literal(arg, params[p].type)};\n`).join("")}    call(answer${params.map((p) => `, ${p.name}`).join("")});
}
`).join("")}
struct Start {
    Start() {
        static void (*const cases[])(Json&) = {${[...cases.map((_, i) => `case_${i}`), "nullptr"].join(", ")}};
        run_all(cases, ${cases.length});
    }
} start;

}
`;
}

export const cppTests: TestWriter = {
    starter(tests, example) {
        const { name, params, returns } = tests;
        const used = usedTypes(tests);
        const takes = params.map((p) => p.type);
        const call = `Solution().${name}(${params.map((p) => p.name).join(", ")})`;
        const print = returns === "bool" ? `cout << (${call} ? "true" : "false") << endl;`
            : PLACEHOLDERS[returns] && returns !== "list" && returns !== "tree" ? `cout << ${call} << endl;`
            : `print(${call});\n    cout << endl;`;
        return `#include <algorithm>
#include <climits>
#include <iostream>
#include <queue>
#include <stack>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>
using namespace std;
${used.some(isList) ? LIST_NODE : ""}${used.includes("tree") ? TREE_NODE : ""}
class Solution {
public:
    ${TYPES[returns]} ${name}(${params.map((p) => `${TYPES[p.type]}${TYPES[p.type].startsWith("vector") ? "&" : ""} ${p.name}`).join(", ")}) {
        // Write your answer here
        return ${PLACEHOLDERS[returns] ?? "{}"};
    }
};
${takes.some(isList) ? TO_LIST : ""}${takes.includes("tree") ? TO_TREE : ""}${print.startsWith("print") ? printers(returns) : ""}
int main() {
${params.map((p, i) => `    ${TYPES[p.type]} ${p.name} = ${shortLiteral(example.args[i], p.type)};\n`).join("")}    ${print}
    return 0;
}
`;
    },

    program(code, tests, cases, mark) {
        const { isOpen, hasMain } = scan(code);
        // Without its last bracket the file does not compile. Alone, the error names one of its own lines.
        // Brackets in an #if can be there twice, so then nobody can tell.
        if (isOpen && !/^\s*#\s*if/m.test(code)) return code;
        // The tests run before main and then end the program. Renaming main instead would bring a
        // warning when it has no return.
        return `${code}\n${runtime(mark)}${testCases(tests, cases)}${hasMain ? "" : "\nint main() {}\n"}`;
    },
};
