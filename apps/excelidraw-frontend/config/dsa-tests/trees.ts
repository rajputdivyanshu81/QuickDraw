import { classTests, range, type ProblemTests, type Value } from "./types";

/** Every node has only a right child, or only a left child. */
const rightChain = (values: number[]): Value[] => values.flatMap((n, i) => (i ? [null, n] : [n]));
const leftChain = (values: number[]): Value[] => values.flatMap((n, i) => (i < values.length - 1 && i ? [n, null] : [n]));

/** 1 to 127 as a full binary search tree with 7 levels */
const FULL = range(0, 7).flatMap((level) => range(0, 2 ** level).map((n) => (2 * n + 1) * 2 ** (6 - level)));
const fullPreorder = (middle: number, step: number): number[] =>
    step < 1 ? [middle] : [middle, ...fullPreorder(middle - step, step / 2), ...fullPreorder(middle + step, step / 2)];

const letter = (n: number) => String.fromCharCode(97 + (Math.floor(n) % 26));
/** A different word for each number below 676 */
const word = (n: number) => letter(n) + letter(n / 26) + letter(n * 7);

export const TREES: Record<string, ProblemTests> = {
    "invert-binary-tree": {
        name: "invertTree",
        params: [{ name: "root", type: "tree" }],
        returns: "tree",
        cases: [
            { args: [[]], expected: [] },
            { args: [[1]], expected: [1] },
            { args: [[1, 2]], expected: [1, null, 2] },
            { args: [[1, 2, 3, null, 4, 5]], expected: [1, 3, 2, null, 5, 4] },
            { args: [[3, 3, 3, -1, null, null, -1]], expected: [3, 3, 3, -1, null, null, -1] },
            { args: [rightChain(range(1, 101))], expected: leftChain(range(1, 101)) },
            { args: [range(1, 128)], expected: range(0, 7).flatMap((level) => range(2 ** level, 2 ** (level + 1)).reverse()) },
        ],
    },
    "maximum-depth-of-binary-tree": {
        name: "maxDepth",
        params: [{ name: "root", type: "tree" }],
        returns: "int",
        cases: [
            { args: [[]], expected: 0 },
            { args: [[1]], expected: 1 },
            { args: [[1, 2, 3]], expected: 2 },
            { args: [[1, 2, 3, 4, null, null, null, 5]], expected: 4 },
            { args: [[0, 0, -1, null, null, 0]], expected: 3 },
            { args: [range(1, 256)], expected: 8 },
            { args: [rightChain(range(1, 151))], expected: 150 },
        ],
    },
    "diameter-of-binary-tree": {
        name: "diameter",
        params: [{ name: "root", type: "tree" }],
        returns: "int",
        cases: [
            { args: [[1]], expected: 0 },
            { args: [[1, 2]], expected: 1 },
            { args: [[1, 2, 3]], expected: 2 },
            { args: [[4, 4, 4, 4]], expected: 3 },
            { args: [[1, 2, null, 3, 4, 5, null, null, 6, 7, null, null, 8]], expected: 6 },
            { args: [leftChain(range(1, 151))], expected: 149 },
            { args: [range(1, 128)], expected: 12 },
        ],
    },
    "balanced-binary-tree": {
        name: "isBalanced",
        params: [{ name: "root", type: "tree" }],
        returns: "bool",
        cases: [
            { args: [[]], expected: true },
            { args: [[1]], expected: true },
            { args: [[1, null, 2, null, 3]], expected: false },
            { args: [[1, 2, 2, 3, null, null, 3, 4, null, null, 4]], expected: false },
            { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, null, 11, null, null, null, 12]], expected: true },
            { args: [range(1, 201)], expected: true },
            { args: [[...range(1, 128), ...range(0, 127).map(() => null), 128, 129]], expected: false },
            { args: [leftChain(range(1, 101))], expected: false },
        ],
    },
    "same-tree": {
        name: "isSameTree",
        params: [{ name: "first", type: "tree" }, { name: "second", type: "tree" }],
        returns: "bool",
        cases: [
            { args: [[], []], expected: true },
            { args: [[], [0]], expected: false },
            { args: [[0], []], expected: false },
            { args: [[1, 2, 3], [1, 3, 2]], expected: false },
            { args: [[1, 1, null, 1], [1, 1, null, null, 1]], expected: false },
            { args: [[-5, 0, -5, null, 3], [-5, 0, -5, null, 3]], expected: true },
            { args: [range(1, 201), range(1, 201)], expected: true },
            { args: [range(1, 201), [...range(1, 200), -200]], expected: false },
        ],
    },
    "subtree-of-another-tree": {
        name: "isSubtree",
        params: [{ name: "root", type: "tree" }, { name: "part", type: "tree" }],
        returns: "bool",
        cases: [
            { args: [[1], [1]], expected: true },
            { args: [[12], [2]], expected: false },
            { args: [[1, 2, 3], [1, 2]], expected: false },
            { args: [[3, 4, 5, 1, 2], [4, 2, 1]], expected: false },
            { args: [[5, 5, null, 5, 2], [5, 5, 2]], expected: true },
            { args: [[1, 2, 3, null, -4], [2, -4]], expected: false },
            { args: [range(1, 256), range(0, 6).flatMap((level) => range(4 * 2 ** level, 5 * 2 ** level))], expected: true },
            { args: [rightChain(range(0, 150).map(() => 1)), rightChain([...range(0, 80).map(() => 1), 2])], expected: false },
        ],
    },
    "lowest-common-ancestor-of-a-binary-search-tree": {
        name: "lowestCommonAncestor",
        params: [{ name: "root", type: "tree" }, { name: "first", type: "int" }, { name: "second", type: "int" }],
        returns: "int",
        cases: [
            { args: [[2, 1], 2, 1], expected: 2 },
            { args: [[2, 1, 3], 1, 3], expected: 2 },
            { args: [[2, 1, 3], 3, 1], expected: 2 },
            { args: [[-10, -20, 0, null, -15, -5], -15, -20], expected: -20 },
            { args: [[-10, -20, 0, null, -15, -5], -5, -15], expected: -10 },
            { args: [FULL, 97, 127], expected: 112 },
            { args: [FULL, 47, 33], expected: 40 },
            { args: [rightChain(range(1, 151)), 149, 90], expected: 90 },
        ],
    },
    "binary-tree-right-side-view": {
        name: "rightSideView",
        params: [{ name: "root", type: "tree" }],
        returns: "int[]",
        cases: [
            { args: [[]], expected: [] },
            { args: [[1]], expected: [1] },
            { args: [[1, 2, 3, 4]], expected: [1, 3, 4] },
            { args: [[1, 2, 3, null, null, 4, null, 5]], expected: [1, 3, 4, 5] },
            { args: [[0, -1, -1, null, 5, null, null, 6]], expected: [0, -1, 5, 6] },
            { args: [leftChain(range(1, 101))], expected: range(1, 101) },
            { args: [range(1, 201)], expected: [1, 3, 7, 15, 31, 63, 127, 200] },
        ],
    },
    "count-good-nodes-in-binary-tree": {
        name: "goodNodes",
        params: [{ name: "root", type: "tree" }],
        returns: "int",
        cases: [
            { args: [[-3]], expected: 1 },
            { args: [[-1, -2, 0]], expected: 2 },
            { args: [[5, 4, 3, 2, 1]], expected: 1 },
            { args: [[2, 2, 2, 2]], expected: 4 },
            { args: [[9, 1, 8, 5, null, null, 9]], expected: 2 },
            { args: [range(1, 201)], expected: 200 },
            { args: [[200, ...range(1, 202)]], expected: 3 },
        ],
    },
    "validate-binary-search-tree": {
        name: "isValidBST",
        params: [{ name: "root", type: "tree" }],
        returns: "bool",
        cases: [
            { args: [[1]], expected: true },
            { args: [[2, 2]], expected: false },
            { args: [[2, null, 2]], expected: false },
            { args: [[1, 2]], expected: false },
            { args: [[40, 20, 60, null, null, 30, 70]], expected: false },
            { args: [[-1000000000, null, 1000000000, 0]], expected: true },
            { args: [FULL], expected: true },
            { args: [FULL.map((n) => (n === 63 ? 65 : n))], expected: false },
        ],
    },
    "kth-smallest-element-in-a-bst": {
        name: "kthSmallest",
        params: [{ name: "root", type: "tree" }, { name: "k", type: "int" }],
        returns: "int",
        cases: [
            { args: [[1], 1], expected: 1 },
            { args: [[2, 1, 3], 3], expected: 3 },
            { args: [[30, 20, null, 10], 1], expected: 10 },
            { args: [[-3, -8, 0, null, -5], 2], expected: -5 },
            { args: [FULL, 64], expected: 64 },
            { args: [FULL.map((n) => 3 * n - 200), 100], expected: 100 },
            { args: [rightChain(range(1, 151)), 150], expected: 150 },
        ],
    },
    "construct-binary-tree-from-preorder-and-inorder-traversal": {
        name: "buildTree",
        params: [{ name: "preorder", type: "int[]" }, { name: "inorder", type: "int[]" }],
        returns: "tree",
        cases: [
            { args: [[1], [1]], expected: [1] },
            { args: [[1, 2], [1, 2]], expected: [1, null, 2] },
            { args: [[3, 2, 1], [1, 2, 3]], expected: [3, 2, null, 1] },
            { args: [[-1, 3, 0, -4], [0, 3, -4, -1]], expected: [-1, 3, null, 0, -4] },
            { args: [[1, 2, 3, 4, 5], [2, 4, 5, 3, 1]], expected: [1, 2, null, null, 3, 4, null, null, 5] },
            { args: [range(1, 151), range(1, 151)], expected: rightChain(range(1, 151)) },
            { args: [fullPreorder(64, 32), range(1, 128)], expected: FULL },
        ],
    },
    "binary-tree-maximum-path-sum": {
        name: "maxPathSum",
        params: [{ name: "root", type: "tree" }],
        returns: "int",
        cases: [
            { args: [[-7]], expected: -7 },
            { args: [[-3, -2, -9]], expected: -2 },
            { args: [[1, -2, 3]], expected: 4 },
            { args: [[5, -6, -7]], expected: 5 },
            { args: [[10, 9, 20, -4, -4, 15, 7]], expected: 54 },
            { args: [range(1, 101).map((n) => -n)], expected: -1 },
            { args: [range(1, 128)], expected: 464 },
        ],
    },
    "serialize-and-deserialize-binary-tree": {
        name: "serialize",
        then: "deserialize",
        params: [{ name: "root", type: "tree" }],
        returns: "tree",
        cases: [
            { args: [[]], expected: [] },
            { args: [[0]], expected: [0] },
            { args: [[1, null, 2]], expected: [1, null, 2] },
            { args: [[-1000, 1000, null, -1]], expected: [-1000, 1000, null, -1] },
            { args: [[5, 5, 5, null, null, 5]], expected: [5, 5, 5, null, null, 5] },
            { args: [[1, 2, null, null, 3, 4]], expected: [1, 2, null, null, 3, 4] },
            { args: [range(-100, 101)], expected: range(-100, 101) },
            { args: [rightChain(range(1, 101))], expected: rightChain(range(1, 101)) },
        ],
    },
    "implement-trie-prefix-tree": classTests("PrefixTree", [], [
        { name: "insert", params: [{ name: "word", type: "string" }], returns: null },
        { name: "search", params: [{ name: "word", type: "string" }], returns: "bool" },
        { name: "startsWith", params: [{ name: "prefix", type: "string" }], returns: "bool" },
    ], [
        { args: [["PrefixTree", "search", "startsWith"], [[], ["a"], ["a"]]], expected: [null, false, false] },
        {
            args: [["PrefixTree", "insert", "search", "insert", "search", "search"], [[], ["card"], ["car"], ["car"], ["car"], ["card"]]],
            expected: [null, null, false, null, true, true],
        },
        {
            args: [
                ["PrefixTree", "insert", "startsWith", "startsWith", "search", "startsWith"],
                [[], ["planet"], ["planet"], ["lan"], ["planets"], ["planets"]],
            ],
            expected: [null, null, true, false, false, false],
        },
        {
            args: [
                ["PrefixTree", "insert", "insert", "search", "startsWith", "startsWith", "startsWith"],
                [[], ["ab"], ["cd"], ["ad"], ["ad"], ["c"], ["d"]],
            ],
            expected: [null, null, null, false, false, true, false],
        },
        {
            args: [["PrefixTree", "insert", "insert", "search", "search", "search"], [[], ["zz"], ["zz"], ["zz"], ["z"], ["zzz"]]],
            expected: [null, null, null, true, false, false],
        },
        {
            args: [
                ["PrefixTree", ...range(0, 100).map(() => "insert"), ...range(0, 60).map(() => "search"), "startsWith", "startsWith"],
                [[], ...range(0, 100).map((n) => [word(n)]), ...range(70, 130).map((n) => [word(n)]), ["bd"], ["be"]],
            ],
            expected: [null, ...range(0, 100).map(() => null), ...range(70, 130).map((n) => n < 100), true, false],
        },
    ]),
    "design-add-and-search-words-data-structure": classTests("WordDictionary", [], [
        { name: "addWord", params: [{ name: "word", type: "string" }], returns: null },
        { name: "search", params: [{ name: "pattern", type: "string" }], returns: "bool" },
    ], [
        { args: [["WordDictionary", "search", "addWord", "search", "search"], [[], ["."], ["a"], ["."], [".a"]]], expected: [null, false, null, true, false] },
        {
            args: [
                ["WordDictionary", "addWord", "search", "search", "search", "search", "search"],
                [[], ["lamp"], [".amp"], ["la.p"], ["lam."], ["..."], ["lamp."]],
            ],
            expected: [null, null, true, true, true, false, false],
        },
        {
            args: [
                ["WordDictionary", "addWord", "addWord", "search", "search", "search", "search"],
                [[], ["abc"], ["xbd"], [".bd"], ["a.d"], ["x.c"], ["..c"]],
            ],
            expected: [null, null, null, true, false, false, true],
        },
        {
            args: [
                ["WordDictionary", "addWord", "addWord", "search", "search", "addWord", "search"],
                [[], ["sand"], ["sand"], ["san"], ["sa."], ["sad"], ["sa."]],
            ],
            expected: [null, null, null, false, false, null, true],
        },
        {
            args: [
                ["WordDictionary", ...range(0, 100).map(() => "addWord"), ...range(0, 40).map(() => "search")],
                [[], ...range(0, 100).map((n) => [word(n)]), ...[...range(80, 100), ...range(130, 150)].map((n) => ["." + word(n).slice(1)])],
            ],
            expected: [null, ...range(0, 100).map(() => null), ...range(0, 40).map((n) => n < 20)],
        },
    ]),
    "word-search-ii": {
        name: "findWords",
        params: [{ name: "board", type: "string[]" }, { name: "words", type: "string[]" }],
        returns: "string[]",
        anyOrder: "outer",
        cases: [
            { args: [["a"], ["b", "a"]], expected: ["a"] },
            { args: [["ab", "cd"], ["ad", "abdc", "bc", "acdb"]], expected: ["abdc", "acdb"] },
            { args: [["cars"], ["car", "cars", "ca", "scar", "rac"]], expected: ["car", "cars", "ca", "rac"] },
            { args: [["aba"], ["ab", "ba", "aba", "bab"]], expected: ["ab", "ba", "aba"] },
            { args: [["aaa", "aaa"], ["aaaaaaa", "aaaaaa"]], expected: ["aaaaaa"] },
            { args: [["s", "u", "n"], ["sun", "nus", "sn"]], expected: ["sun", "nus"] },
            {
                args: [
                    range(0, 12).map((row) => range(0, 12).map((n) => letter(12 * row + n)).join("")),
                    [
                        ...range(0, 26).map((n) => letter(n) + letter(n + 1) + letter(n + 13)),
                        ...range(0, 26).map((n) => letter(n) + letter(n + 2) + letter(n + 3)),
                        "abcdefghijkl", "lkjihgfedcba", "abcdefghijka",
                    ],
                ],
                expected: [...range(0, 26).map((n) => letter(n) + letter(n + 1) + letter(n + 13)), "abcdefghijkl", "lkjihgfedcba"],
            },
        ],
    },
};
