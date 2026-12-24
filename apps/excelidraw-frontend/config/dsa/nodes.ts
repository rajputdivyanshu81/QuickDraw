import type { DsaProblem } from "./types";

export const NODES: DsaProblem[] = [
    {
        id: "linked-list-cycle",
        title: "Linked List Cycle",
        difficulty: "Easy",
        description: "You get the first node of a linked list. Decide whether the list goes round in a circle, so that somebody who follows the arrows never reaches an end.\n\nIn the examples, head holds the values in order and pos is the position the last node points back to, or -1 when the list ends normally. Your function gets only the first node, not pos.",
        examples: [
            { input: "head = [6, 1, 9, 4], pos = 1", output: "true", explanation: "The last node, 4, points back to the node with 1." },
            { input: "head = [2, 5], pos = -1", output: "false", explanation: "The node with 5 points to nothing, so the list ends there." },
        ],
        constraints: [
            "The list has 0 to 10,000 nodes.",
            "Values can appear more than once.",
            "Do not change the list.",
        ],
    },
    {
        id: "copy-list-with-random-pointer",
        title: "Copy List With Random Pointer",
        difficulty: "Medium",
        description: "Each node of a linked list has a value, an arrow to the next node, and a second arrow called random that points to any node of the list or to nothing. Make a full copy with new nodes only and return its first node. The arrows of the copy must point to nodes of the copy.\n\nIn the examples, each node is written as [value, position of its random node], and the position is -1 when random points to nothing.",
        examples: [
            { input: "head = [[5, 2], [8, -1], [3, 0]]", output: "[[5, 2], [8, -1], [3, 0]]", explanation: "The copy looks the same: 5 and 3 point at each other with random, and 8 points to nothing." },
            { input: "head = [[4, 0]]", output: "[[4, 0]]", explanation: "The only node points to itself, so its copy points to itself too." },
        ],
        constraints: [
            "The list has 0 to 1,000 nodes.",
            "Values can appear more than once.",
            "No node of the copy may be a node of the given list.",
        ],
    },
    {
        id: "clone-graph",
        title: "Clone Graph",
        difficulty: "Medium",
        description: "You get one node of a connected graph. Each node has a value and a list of its neighbours. Make a full copy of the graph with new nodes only, and return the copy of the node you got.\n\nIn the examples, the nodes have the values 1, 2, 3 and so on, and the graph is written as the neighbours of node 1, then those of node 2, and so on. Your function gets node 1, or nothing when the graph is empty.",
        examples: [
            { input: "graph = [[2, 3], [1], [1]]", output: "[[2, 3], [1], [1]]", explanation: "Node 1 is connected to 2 and 3. The copy has three new nodes with the same connections." },
            { input: "graph = [[]]", output: "[[]]", explanation: "There is one node and it has no neighbours." },
        ],
        constraints: [
            "The graph has 0 to 100 nodes, and every node can be reached from node 1.",
            "Connections go both ways. No node is connected to itself, and no two nodes are connected twice.",
            "Keep the neighbours of each node in the same order.",
        ],
    },
];
