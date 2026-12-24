import type { DsaProblem } from "./types";

const WRITTEN = "A tree is written level by level, from left to right, with null where a node has no child on that side.";
const ORDERED = "In a binary search tree, every value on the left side of a node is smaller than the value of the node, and every value on its right side is larger.";

export const TREES: DsaProblem[] = [
    {
        id: "invert-binary-tree",
        title: "Invert Binary Tree",
        difficulty: "Easy",
        description: `Turn a binary tree into its mirror image: at every node, the left and the right side change places. Return the root of the tree. ${WRITTEN}`,
        examples: [
            { input: "root = [5, 2, 8, 1, 3]", output: "[5, 8, 2, null, null, 3, 1]", explanation: "2 and 8 change places. 2 takes its children along, and they change places too." },
            { input: "root = [4, 6, null, 7]", output: "[4, null, 6, null, 7]", explanation: "Every child was on the left and is now on the right." },
        ],
        constraints: [
            "The tree has 0 to 1,000 nodes. An empty tree stays empty.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "maximum-depth-of-binary-tree",
        title: "Maximum Depth of Binary Tree",
        difficulty: "Easy",
        description: `Return the depth of a binary tree: the number of nodes on the longest way from the root down to a node without children. The root and the last node both count. ${WRITTEN}`,
        examples: [
            { input: "root = [6, 3, 9, null, 4, null, null, 1]", output: "4", explanation: "The longest way down is 6, 3, 4, 1." },
            { input: "root = [2, null, 7]", output: "2", explanation: "The way down is 2, 7." },
        ],
        constraints: [
            "The tree has 0 to 5,000 nodes. An empty tree has depth 0.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "diameter-of-binary-tree",
        title: "Diameter of Binary Tree",
        difficulty: "Easy",
        description: `The diameter of a binary tree is the length of the longest path between any two of its nodes. The length is the number of steps from one node to the next, not the number of nodes. The path does not have to go through the root. Return the diameter. ${WRITTEN}`,
        examples: [
            { input: "root = [8, 3, 5, null, 6, null, null, 2]", output: "4", explanation: "The path 2, 6, 3, 8, 5 has 4 steps." },
            { input: "root = [1, null, 2, 3, 4, 5, null, null, 6, 7]", output: "5", explanation: "The path 7, 5, 3, 2, 4, 6 has 5 steps. It turns at 2 and never reaches the root." },
        ],
        constraints: [
            "The tree has 1 to 5,000 nodes. A single node has diameter 0.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "balanced-binary-tree",
        title: "Balanced Binary Tree",
        difficulty: "Easy",
        description: `The height of a tree is the number of its levels, and an empty tree has height 0. A binary tree is balanced when, at every one of its nodes, the heights of the left and the right side differ by at most 1. Decide whether a tree is balanced. ${WRITTEN}`,
        examples: [
            { input: "root = [5, 3, 8, null, 4]", output: "true", explanation: "At 5 the sides have heights 2 and 1, and at 3 they have 0 and 1. The other nodes have no children." },
            { input: "root = [5, 3, null, 1]", output: "false", explanation: "At 5 the left side has height 2 and the right side has height 0." },
        ],
        constraints: [
            "The tree has 0 to 5,000 nodes. An empty tree is balanced.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "same-tree",
        title: "Same Tree",
        difficulty: "Easy",
        description: `Decide whether two binary trees are the same: they have the same shape, and nodes at the same place have the same value. ${WRITTEN}`,
        examples: [
            { input: "first = [4, 2, 7], second = [4, 2, 7]", output: "true", explanation: "Each of the three places holds the same value in both trees." },
            { input: "first = [4, 2], second = [4, null, 2]", output: "false", explanation: "2 is a left child in the first tree and a right child in the second." },
        ],
        constraints: [
            "Each tree has 0 to 1,000 nodes. Two empty trees are the same.",
            "Values are from -10,000 to 10,000 and can repeat.",
        ],
    },
    {
        id: "subtree-of-another-tree",
        title: "Subtree of Another Tree",
        difficulty: "Easy",
        description: `A subtree is one node of a tree together with everything below it. Decide whether the tree part is the same as some subtree of the tree root, in shape and in values. The whole tree counts as a subtree too. ${WRITTEN}`,
        examples: [
            { input: "root = [9, 4, 7, 1, 6], part = [4, 1, 6]", output: "true", explanation: "The left child of 9 is a 4 with the children 1 and 6, and nothing is below them." },
            { input: "root = [9, 4, 7, 1, 6, null, null, null, null, 2], part = [4, 1, 6]", output: "false", explanation: "Here the 6 has a child 2, which part does not have." },
        ],
        constraints: [
            "The tree root has 1 to 2,000 nodes and part has 1 to 1,000.",
            "Values are from -10,000 to 10,000 and can repeat.",
        ],
    },
    {
        id: "lowest-common-ancestor-of-a-binary-search-tree",
        title: "Lowest Common Ancestor of a Binary Search Tree",
        difficulty: "Medium",
        description: `${ORDERED} You get such a tree and the values of two of its nodes, first and second. A common ancestor is a node whose subtree, the node itself together with everything below it, holds both of them. Return the value of the common ancestor that is furthest from the root. ${WRITTEN}`,
        examples: [
            { input: "root = [50, 30, 70, 20, 40, 60, 80, null, null, 35, 45], first = 35, second = 20", output: "30", explanation: "Both 30 and 50 have 35 and 20 below them, and 30 is further down." },
            { input: "root = [15, 10, null, 5, 12], first = 10, second = 5", output: "10", explanation: "5 is below 10, and a node belongs to its own subtree." },
        ],
        constraints: [
            "The tree has 2 to 5,000 nodes, and no value appears twice.",
            "Values are from -1,000,000,000 to 1,000,000,000.",
            "The two values are different, and both are in the tree. Either one can be the larger.",
        ],
    },
    {
        id: "binary-tree-right-side-view",
        title: "Binary Tree Right Side View",
        difficulty: "Medium",
        description: `Somebody stands to the right of a binary tree and looks at it. On each level, only the node that is furthest to the right can be seen. Return the values of these nodes from the top level to the bottom level. ${WRITTEN}`,
        examples: [
            { input: "root = [6, 2, 9, 4, null, null, null, 7]", output: "[6, 9, 4, 7]", explanation: "9 hides the 2. The right side ends there, so 4 and 7 from the left side can be seen." },
            { input: "root = [3, 8, null, null, 5]", output: "[3, 8, 5]", explanation: "Each level has only one node, so all of them can be seen." },
        ],
        constraints: [
            "The tree has 0 to 1,000 nodes. An empty tree gives an empty list.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "count-good-nodes-in-binary-tree",
        title: "Count Good Nodes in Binary Tree",
        difficulty: "Medium",
        description: `A node of a binary tree is good when no node on the way from the root to it has a larger value. An equal value is fine, and the root is always good. Return the number of good nodes. ${WRITTEN}`,
        examples: [
            { input: "root = [4, 2, 6, 5, 1, null, 3]", output: "3", explanation: "4, 6 and 5 are good. 2 and 1 are below the larger 4, and 3 is below the larger 6." },
            { input: "root = [3, 3, null, 1]", output: "2", explanation: "Both nodes with a 3 are good. 1 is below larger values." },
        ],
        constraints: [
            "The tree has 1 to 5,000 nodes.",
            "Values are from -10,000 to 10,000 and can repeat.",
        ],
    },
    {
        id: "validate-binary-search-tree",
        title: "Validate Binary Search Tree",
        difficulty: "Medium",
        description: `${ORDERED} This holds for everything below the node, not only for its children, and equal values are not allowed. Decide whether a binary tree is a binary search tree. ${WRITTEN}`,
        examples: [
            { input: "root = [20, 10, 30, null, 15]", output: "true", explanation: "10 and 15 are smaller than 20, 15 is larger than 10, and 30 is larger than 20." },
            { input: "root = [20, 10, 30, null, 25]", output: "false", explanation: "25 is on the left side of 20, but it is larger than 20." },
        ],
        constraints: [
            "The tree has 1 to 5,000 nodes.",
            "Values are from -1,000,000,000 to 1,000,000,000.",
        ],
    },
    {
        id: "kth-smallest-element-in-a-bst",
        title: "Kth Smallest Element in a BST",
        difficulty: "Medium",
        description: `${ORDERED} You get such a tree and a number k. Return the k-th smallest value in the tree. The smallest value has k = 1. ${WRITTEN}`,
        examples: [
            { input: "root = [8, 4, 12, 2, 6], k = 3", output: "6", explanation: "From small to large the values are 2, 4, 6, 8, 12, and the third is 6." },
            { input: "root = [5, null, 9, 7], k = 1", output: "5", explanation: "Nothing is on the left side of 5, so it is the smallest value." },
        ],
        constraints: [
            "The tree has 1 to 5,000 nodes, and no value appears twice.",
            "Values are from -10,000 to 10,000.",
            "k is from 1 to the number of nodes.",
        ],
    },
    {
        id: "construct-binary-tree-from-preorder-and-inorder-traversal",
        title: "Construct Binary Tree from Preorder and Inorder Traversal",
        difficulty: "Medium",
        description: `The values of one binary tree were written down in two ways. The list preorder has each node first, then everything on its left side, then everything on its right side. The list inorder has the left side first, then the node, then the right side. Both rules hold at every node. Build the tree and return its root. ${WRITTEN}`,
        examples: [
            { input: "preorder = [7, 2, 5, 9], inorder = [2, 5, 7, 9]", output: "[7, 2, 9, null, 5]", explanation: "7 is the root. 2 and 5 are on its left side and 9 is on its right side. 5 comes after 2 in both lists, so it is the right child of 2." },
            { input: "preorder = [1, 2], inorder = [2, 1]", output: "[1, 2]", explanation: "1 is the root, and 2 comes before it in inorder, so 2 is its left child." },
        ],
        constraints: [
            "The tree has 1 to 3,000 nodes, and both lists hold all of its values.",
            "Values are from -3,000 to 3,000, and no value appears twice.",
            "Exactly one tree fits the two lists.",
        ],
    },
    {
        id: "binary-tree-maximum-path-sum",
        title: "Binary Tree Maximum Path Sum",
        difficulty: "Hard",
        description: `A path in a binary tree starts at any node and goes on from node to node along the lines between parent and child. It uses no node twice, and it can be a single node. It does not have to go through the root. Add up the values on a path, and return the largest sum that any path has. ${WRITTEN}`,
        examples: [
            { input: "root = [2, 6, -5, 3, null, 8]", output: "14", explanation: "The path 3, 6, 2, -5, 8 has the sum 14. Going over -5 is worth it because of the 8." },
            { input: "root = [-8, 4, 1, 5, 3]", output: "12", explanation: "The path 5, 4, 3 has the sum 12. Going on to the root would make it smaller." },
        ],
        constraints: [
            "The tree has 1 to 5,000 nodes.",
            "Values are from -1,000 to 1,000 and can repeat.",
            "A path has at least one node, so the answer can be negative.",
        ],
    },
    {
        id: "serialize-and-deserialize-binary-tree",
        title: "Serialize and Deserialize Binary Tree",
        difficulty: "Hard",
        description: `Write two functions. serialize turns a binary tree into one text. deserialize gets only that text and builds the same tree again, with the same shape and the same values. You choose what the text looks like. The tests look at the tree that deserialize returns. ${WRITTEN}`,
        examples: [
            { input: "root = [3, 8, -2, null, 6]", output: "[3, 8, -2, null, 6]", explanation: "The tree that comes back has the same shape, with 6 as the right child of 8." },
            { input: "root = [10, 1, null, 1]", output: "[10, 1, null, 1]", explanation: "The text has to keep 10 and 1 apart, and to show that both children are on the left." },
        ],
        constraints: [
            "The tree has 0 to 5,000 nodes. An empty tree comes back as an empty tree.",
            "Values are from -1,000 to 1,000 and can repeat.",
            "Do not keep the tree anywhere outside the text.",
        ],
    },
    {
        id: "implement-trie-prefix-tree",
        title: "Implement Trie Prefix Tree",
        difficulty: "Medium",
        description: "Write the class PrefixTree, which remembers words and starts empty. insert(word) adds a word. search(word) returns true if exactly this word was added before, and false if not. startsWith(prefix) returns true if at least one added word begins with the prefix, and false if not. A word also begins with itself.",
        examples: [
            { input: 'operations = ["PrefixTree", "insert", "search", "search", "startsWith"], values = [[], ["river"], ["river"], ["riv"], ["riv"]]', output: "[null, null, true, false, true]", explanation: "river was added. riv was not, but river begins with it." },
            { input: 'operations = ["PrefixTree", "search", "insert", "startsWith"], values = [[], ["sun"], ["sun"], ["sunny"]]', output: "[null, false, null, false]", explanation: "The search comes before sun is added. No added word begins with sunny, which is longer than sun." },
        ],
        constraints: [
            "Each word and prefix has 1 to 200 characters, all of them small letters a to z.",
            "There are up to 10,000 calls.",
            "The same word can be added more than once. That changes nothing.",
        ],
    },
    {
        id: "design-add-and-search-words-data-structure",
        title: "Design Add and Search Words Data Structure",
        difficulty: "Medium",
        description: "Write the class WordDictionary, which remembers words and starts empty. addWord(word) adds a word. search(pattern) returns true if at least one added word fits the pattern, and false if not. A pattern has letters and dots. A dot stands for exactly one letter, whichever it is, and a letter stands for itself. The whole word has to fit the whole pattern.",
        examples: [
            { input: 'operations = ["WordDictionary", "addWord", "search", "search", "search"], values = [[], ["oak"], ["o.k"], ["oa"], ["..."]]', output: "[null, null, true, false, true]", explanation: "The dot in o.k stands for a. oa is only a part of oak. Any word of three letters fits three dots." },
            { input: 'operations = ["WordDictionary", "addWord", "search", "addWord", "search"], values = [[], ["to"], ["to."], ["top"], ["to."]]', output: "[null, null, false, null, true]", explanation: "A dot cannot stand for nothing, so to does not fit. top does, once it is added." },
        ],
        constraints: [
            "Each word and pattern has 1 to 25 characters. Words use only the small letters a to z.",
            "A pattern has at most 3 dots.",
            "There are up to 10,000 calls. The same word can be added more than once.",
        ],
    },
    {
        id: "word-search-ii",
        title: "Word Search II",
        difficulty: "Hard",
        description: "You get a board of letters, with one text for each row, and a list of words. A word is on the board when you can spell it by starting at any letter and moving to a neighbour for each next letter. Neighbours touch at the top, bottom, left or right, not at a corner. Within one word, no place on the board is used twice. Return all words of the list that are on the board. Return them in any order.",
        examples: [
            { input: 'board = ["tame", "oxip", "nesl"], words = ["exam", "lime", "not"]', output: '["exam", "not"]', explanation: "exam starts in the bottom row, goes up over x to a, and then right to m. not goes up the first column. The only l has no i next to it." },
            { input: 'board = ["ab"], words = ["aba"]', output: "[]", explanation: "The board has only one a, and it cannot be used twice." },
        ],
        constraints: [
            "The board has 1 to 12 rows and 1 to 12 columns.",
            "There are 1 to 1,000 words of 1 to 12 letters each, and no word is in the list twice.",
            "The board and the words use only the small letters a to z.",
            "Return each word once, also when it is on the board in several places.",
        ],
    },
];
