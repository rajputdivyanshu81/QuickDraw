import { NODES as TESTS } from "@/config/dsa-tests/nodes";

/** The starter with an answer in place of the empty one */
const filled = (id: string, answer: string) =>
    TESTS[id].custom!.python.starter.replace(/ +# Write your answer here\n.*\n/, () => answer);

export const NODES: Record<string, string> = {
    "linked-list-cycle": filled("linked-list-cycle", `        seen = set()
        while head:
            if head in seen:
                return True
            seen.add(head)
            head = head.next
        return False
`),
    "copy-list-with-random-pointer": filled("copy-list-with-random-pointer", `        node = head
        while node:
            node.next = Node(node.val, node.next)
            node = node.next.next
        node = head
        while node:
            node.next.random = node.random and node.random.next
            node = node.next.next
        first = head and head.next
        node = head
        while node:
            copy = node.next
            node.next = copy.next
            copy.next = copy.next and copy.next.next
            node = node.next
        return first
`),
    "clone-graph": filled("clone-graph", `        if not node:
            return None
        copies = {node: Node(node.val)}
        waiting = [node]
        for one in waiting:
            for other in one.neighbors:
                if other not in copies:
                    copies[other] = Node(other.val)
                    waiting.append(other)
                copies[one].neighbors.append(copies[other])
        return copies[node]
`),
};
