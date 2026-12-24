import { NODES as TESTS } from "@/config/dsa-tests/nodes";

/** The starter with an answer in place of the empty one */
const filled = (id: string, answer: string) =>
    TESTS[id].custom!.typescript.starter.replace(/ +\/\/ Write your answer here\n.*\n/, () => answer);

export const NODES: Record<string, string> = {
    "linked-list-cycle": filled("linked-list-cycle", `    let slow = head;
    let fast = head;
    while (fast?.next) {
        slow = slow!.next;
        fast = fast.next.next;
        if (slow === fast) return true;
    }
    return false;
`),
    "copy-list-with-random-pointer": filled("copy-list-with-random-pointer", `    const copies = new Map<Node, Node>();
    for (let node = head; node; node = node.next) copies.set(node, new Node(node.val));
    for (const [node, copy] of copies) {
        copy.next = node.next && copies.get(node.next)!;
        copy.random = node.random && copies.get(node.random)!;
    }
    return head && copies.get(head)!;
`),
    "clone-graph": filled("clone-graph", `    const copies = new Map<Node, Node>();
    const copyOf = (one: Node): Node => {
        const known = copies.get(one);
        if (known) return known;
        const copy = new Node(one.val);
        copies.set(one, copy);
        copy.neighbors = one.neighbors.map(copyOf);
        return copy;
    };
    return node && copyOf(node);
`),
};
