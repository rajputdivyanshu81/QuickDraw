import { range, type CustomCode, type ProblemTests } from "./types";

/*
 * These problems have nodes that no list of values can show directly. The `call` parts build them,
 * run the person's function, and write its answer as values again. A copy that still uses a node of
 * the original is an error.
 */
const REUSED = "The copy uses a node of the original.";

const CYCLE: Record<"java" | "python" | "cpp" | "typescript", CustomCode> = {
    java: {
        starter: `import java.util.*;

class ListNode {
    int val;
    ListNode next;
    ListNode(int val) { this.val = val; }
}

class Solution {
    public boolean hasCycle(ListNode head) {
        // Write your answer here
        return false;
    }
}
`,
        call: `ListNode[] nodes = new ListNode[head.length];
        for (int i = 0; i < nodes.length; i++) nodes[i] = new ListNode(head[i]);
        for (int i = 1; i < nodes.length; i++) nodes[i - 1].next = nodes[i];
        if (pos >= 0) nodes[nodes.length - 1].next = nodes[pos];
        return new Solution().hasCycle(nodes.length == 0 ? null : nodes[0]);`,
    },
    python: {
        starter: `class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


class Solution:
    def hasCycle(self, head: ListNode | None) -> bool:
        # Write your answer here
        return False
`,
        call: `nodes = [find("ListNode")(val) for val in head]
for node, after in zip(nodes, nodes[1:]):
    node.next = after
if pos >= 0:
    nodes[-1].next = nodes[pos]
return find("hasCycle")(nodes[0] if nodes else None)`,
    },
    cpp: {
        starter: `#include <bits/stdc++.h>
using namespace std;

struct ListNode {
    int val;
    ListNode* next;
    ListNode(int x) : val(x), next(nullptr) {}
};

class Solution {
public:
    bool hasCycle(ListNode* head) {
        // Write your answer here
        return false;
    }
};
`,
        call: `std::vector<ListNode*> nodes;
    for (int val : head) nodes.push_back(new ListNode(val));
    for (std::size_t i = 1; i < nodes.size(); i++) nodes[i - 1]->next = nodes[i];
    if (pos >= 0) nodes.back()->next = nodes[pos];
    return Solution().hasCycle(nodes.empty() ? nullptr : nodes[0]);`,
    },
    typescript: {
        starter: `class ListNode {
    val: number;
    next: ListNode | null;

    constructor(val = 0, next: ListNode | null = null) {
        this.val = val;
        this.next = next;
    }
}

function hasCycle(head: ListNode | null): boolean {
    // Write your answer here
    return false;
}
`,
        call: `const nodes = head.map((val) => new ListNode(val));
nodes.forEach((node, i) => { node.next = nodes[i + 1] ?? null; });
if (pos >= 0) nodes[nodes.length - 1].next = nodes[pos];
return hasCycle(nodes[0] ?? null);`,
    },
};

const RANDOM: typeof CYCLE = {
    java: {
        starter: `import java.util.*;

class Node {
    int val;
    Node next;
    Node random;
    Node(int val) { this.val = val; }
}

class Solution {
    public Node copyRandomList(Node head) {
        // Write your answer here
        return null;
    }
}
`,
        call: `java.util.List<Node> nodes = new java.util.ArrayList<>();
        for (int[] pair : head) nodes.add(new Node(pair[0]));
        java.util.Map<Node, Integer> old = new java.util.IdentityHashMap<>();
        for (int i = 0; i < head.length; i++) {
            Node node = nodes.get(i);
            old.put(node, i);
            node.next = i + 1 < head.length ? nodes.get(i + 1) : null;
            node.random = head[i][1] < 0 ? null : nodes.get(head[i][1]);
        }
        java.util.Map<Node, Integer> places = new java.util.IdentityHashMap<>();
        java.util.List<Node> copy = new java.util.ArrayList<>();
        for (Node node = new Solution().copyRandomList(head.length == 0 ? null : nodes.get(0)); node != null && copy.size() < 1500; node = node.next) {
            if (old.containsKey(node) || old.containsKey(node.random)) throw new IllegalStateException("${REUSED}");
            places.put(node, copy.size());
            copy.add(node);
        }
        java.util.List<int[]> rows = new java.util.ArrayList<>();
        for (Node node : copy) rows.add(new int[]{node.val, node.random == null ? -1 : places.getOrDefault(node.random, -2)});
        return rows;`,
    },
    python: {
        starter: `class Node:
    def __init__(self, val, next=None, random=None):
        self.val = val
        self.next = next
        self.random = random


class Solution:
    def copyRandomList(self, head: Node | None) -> Node | None:
        # Write your answer here
        return None
`,
        call: `nodes = [find("Node")(val) for val, _ in head]
for i, node in enumerate(nodes):
    node.next = nodes[i + 1] if i + 1 < len(nodes) else None
    node.random = nodes[head[i][1]] if head[i][1] >= 0 else None
old = {id(node) for node in nodes}
copy = []
node = find("copyRandomList")(nodes[0] if nodes else None)
while node is not None and len(copy) < 1500:
    if id(node) in old or id(node.random) in old:
        raise ValueError("${REUSED}")
    copy.append(node)
    node = node.next
places = {id(node): i for i, node in enumerate(copy)}
return [[node.val, -1 if node.random is None else places.get(id(node.random), -2)] for node in copy]`,
    },
    cpp: {
        starter: `#include <bits/stdc++.h>
using namespace std;

struct Node {
    int val;
    Node* next;
    Node* random;
    Node(int x) : val(x), next(nullptr), random(nullptr) {}
};

class Solution {
public:
    Node* copyRandomList(Node* head) {
        // Write your answer here
        return nullptr;
    }
};
`,
        call: `std::vector<Node*> nodes, copy;
    for (auto& pair : head) nodes.push_back(new Node(pair[0]));
    for (std::size_t i = 0; i < nodes.size(); i++) {
        nodes[i]->next = i + 1 < nodes.size() ? nodes[i + 1] : nullptr;
        nodes[i]->random = head[i][1] < 0 ? nullptr : nodes[head[i][1]];
    }
    // The place of a node, or -2
    auto place = [](const std::vector<Node*>& all, Node* node) {
        for (std::size_t i = 0; i < all.size(); i++) if (all[i] == node) return (int)i;
        return -2;
    };
    for (Node* node = Solution().copyRandomList(nodes.empty() ? nullptr : nodes[0]); node && copy.size() < 1500; node = node->next) {
        if (place(nodes, node) >= 0 || place(nodes, node->random) >= 0) throw std::string("${REUSED}");
        copy.push_back(node);
    }
    std::vector<std::vector<int>> rows;
    for (Node* node : copy) rows.push_back({node->val, node->random ? place(copy, node->random) : -1});
    return rows;`,
    },
    typescript: {
        starter: `class Node {
    val: number;
    next: Node | null = null;
    random: Node | null = null;

    constructor(val: number) {
        this.val = val;
    }
}

function copyRandomList(head: Node | null): Node | null {
    // Write your answer here
    return null;
}
`,
        call: `const nodes = head.map(([val]) => new Node(val));
nodes.forEach((node, i) => {
    node.next = nodes[i + 1] ?? null;
    node.random = nodes[head[i][1]] ?? null;
});
const copy = [];
for (let node = copyRandomList(nodes[0] ?? null); node && copy.length < 1500; node = node.next) {
    if (nodes.includes(node) || nodes.includes(node.random)) throw new globalThis.Error("${REUSED}");
    copy.push(node);
}
return copy.map((node) => [node.val, node.random ? (copy.includes(node.random) ? copy.indexOf(node.random) : -2) : -1]);`,
    },
};

const GRAPH: typeof CYCLE = {
    java: {
        starter: `import java.util.*;

class Node {
    int val;
    List<Node> neighbors = new ArrayList<>();
    Node(int val) { this.val = val; }
}

class Solution {
    public Node cloneGraph(Node node) {
        // Write your answer here
        return null;
    }
}
`,
        call: `java.util.List<Node> nodes = new java.util.ArrayList<>();
        for (int i = 0; i < graph.length; i++) nodes.add(new Node(i + 1));
        java.util.Set<Node> old = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        old.addAll(nodes);
        for (int i = 0; i < graph.length; i++) {
            for (int other : graph[i]) nodes.get(i).neighbors.add(nodes.get(other - 1));
        }
        java.util.Set<Node> seen = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        java.util.List<Node> copy = new java.util.ArrayList<>();
        Node first = new Solution().cloneGraph(graph.length == 0 ? null : nodes.get(0));
        if (first != null && seen.add(first)) copy.add(first);
        for (int i = 0; i < copy.size() && i < 300; i++) {
            if (old.contains(copy.get(i))) throw new IllegalStateException("${REUSED}");
            for (Node other : copy.get(i).neighbors) if (seen.add(other)) copy.add(other);
        }
        copy.sort((a, b) -> Integer.compare(a.val, b.val));
        java.util.List<java.util.List<Integer>> rows = new java.util.ArrayList<>();
        for (Node node : copy) {
            java.util.List<Integer> row = new java.util.ArrayList<>();
            for (Node other : node.neighbors) row.add(other.val);
            rows.add(row);
        }
        return rows;`,
    },
    python: {
        starter: `class Node:
    def __init__(self, val=0, neighbors=None):
        self.val = val
        self.neighbors = neighbors if neighbors is not None else []


class Solution:
    def cloneGraph(self, node: Node | None) -> Node | None:
        # Write your answer here
        return None
`,
        call: `nodes = [find("Node")(i + 1) for i in range(len(graph))]
for node, others in zip(nodes, graph):
    node.neighbors = [nodes[other - 1] for other in others]
old = {id(node) for node in nodes}
first = find("cloneGraph")(nodes[0] if nodes else None)
copy = [first] if first is not None else []
seen = {id(node) for node in copy}
for node in copy:
    if id(node) in old:
        raise ValueError("${REUSED}")
    for other in node.neighbors:
        if id(other) not in seen and len(copy) < 300:
            seen.add(id(other))
            copy.append(other)
copy.sort(key=lambda node: node.val)
return [[other.val for other in node.neighbors] for node in copy]`,
    },
    cpp: {
        starter: `#include <bits/stdc++.h>
using namespace std;

struct Node {
    int val;
    vector<Node*> neighbors;
    Node(int x) : val(x) {}
};

class Solution {
public:
    Node* cloneGraph(Node* node) {
        // Write your answer here
        return nullptr;
    }
};
`,
        call: `std::vector<Node*> nodes, copy;
    for (std::size_t i = 0; i < graph.size(); i++) nodes.push_back(new Node((int)i + 1));
    for (std::size_t i = 0; i < graph.size(); i++) {
        for (int other : graph[i]) nodes[i]->neighbors.push_back(nodes[other - 1]);
    }
    auto has = [](const std::vector<Node*>& all, Node* node) {
        for (Node* one : all) if (one == node) return true;
        return false;
    };
    Node* first = Solution().cloneGraph(nodes.empty() ? nullptr : nodes[0]);
    if (first) copy.push_back(first);
    for (std::size_t i = 0; i < copy.size() && i < 300; i++) {
        if (has(nodes, copy[i])) throw std::string("${REUSED}");
        for (Node* other : copy[i]->neighbors) if (!has(copy, other)) copy.push_back(other);
    }
    std::vector<std::vector<int>> rows(copy.size());
    for (Node* node : copy) {
        // Smaller values come first
        std::size_t place = 0;
        for (Node* other : copy) if (other->val < node->val) place++;
        for (Node* other : node->neighbors) rows[place].push_back(other->val);
    }
    return rows;`,
    },
    typescript: {
        starter: `class Node {
    val: number;
    neighbors: Node[] = [];

    constructor(val: number) {
        this.val = val;
    }
}

function cloneGraph(node: Node | null): Node | null {
    // Write your answer here
    return null;
}
`,
        call: `const nodes = graph.map((_, i) => new Node(i + 1));
nodes.forEach((node, i) => { node.neighbors = graph[i].map((other) => nodes[other - 1]); });
const first = cloneGraph(nodes[0] ?? null);
const copy = first ? [first] : [];
for (const node of copy) {
    if (nodes.includes(node)) throw new globalThis.Error("${REUSED}");
    for (const other of node.neighbors) if (!copy.includes(other) && copy.length < 300) copy.push(other);
}
copy.sort((a, b) => a.val - b.val);
return copy.map((node) => node.neighbors.map((other) => other.val));`,
    },
};

/** Both functions give back what they got. */
const same = (args: number[][][]) => args.map((rows) => ({ args: [rows], expected: rows }));

export const NODES: Record<string, ProblemTests> = {
    "linked-list-cycle": {
        name: "hasCycle",
        params: [{ name: "head", type: "int[]" }, { name: "pos", type: "int" }],
        returns: "bool",
        custom: CYCLE,
        cases: [
            { args: [[], -1], expected: false },
            { args: [[1], -1], expected: false },
            { args: [[1], 0], expected: true },
            { args: [[7, 7, 7, 7], -1], expected: false },
            { args: [[1, 2], 0], expected: true },
            { args: [range(0, 300), 299], expected: true },
            { args: [range(0, 300), -1], expected: false },
        ],
    },
    "copy-list-with-random-pointer": {
        name: "copyRandomList",
        params: [{ name: "head", type: "int[][]" }],
        returns: "int[][]",
        custom: RANDOM,
        cases: same([
            [],
            [[1, -1]],
            [[3, -1], [3, 0], [3, -1]],
            [[1, 1], [2, 1]],
            [[-7, 3], [0, 3], [0, 0], [9, 1]],
            range(0, 200).map((n) => [n % 10, n % 7 ? 199 - n : -1]),
        ]),
    },
    "clone-graph": {
        name: "cloneGraph",
        params: [{ name: "graph", type: "int[][]" }],
        returns: "int[][]",
        custom: GRAPH,
        cases: same([
            [],
            [[2], [1]],
            [[2, 4], [1, 3], [2, 4], [1, 3]],
            [[4, 3, 2], [1, 4, 3], [2, 1, 4], [3, 2, 1]],
            [[2], [1, 3], [2, 4], [3, 5], [4]],
            range(1, 81).map((n) => [n === 1 ? 80 : n - 1, n === 80 ? 1 : n + 1]),
        ]),
    },
};
