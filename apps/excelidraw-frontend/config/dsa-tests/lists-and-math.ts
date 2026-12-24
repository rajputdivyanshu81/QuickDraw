import { classTests, range, type ProblemTests } from "./types";

const nines = (count: number) => range(0, count).map(() => 9);
const zeros = (count: number) => range(0, count).map(() => 0);

export const LISTS_AND_MATH: Record<string, ProblemTests> = {
    "merge-two-sorted-lists": {
        name: "mergeTwoLists",
        params: [{ name: "first", type: "list" }, { name: "second", type: "list" }],
        returns: "list",
        cases: [
            { args: [[], []], expected: [] },
            { args: [[-3], []], expected: [-3] },
            { args: [[2], [1]], expected: [1, 2] },
            { args: [[-9, -2, 0, 0], [-2, 0, 7]], expected: [-9, -2, -2, 0, 0, 0, 7] },
            { args: [[5, 6, 7], [1, 2]], expected: [1, 2, 5, 6, 7] },
            { args: [range(0, 100).map((n) => 2 * n), range(0, 100).map((n) => 2 * n + 1)], expected: range(0, 200) },
        ],
    },
    "reorder-list": {
        name: "reorderList",
        params: [{ name: "head", type: "list" }],
        returns: "list",
        inPlace: true,
        cases: [
            { args: [[7]], expected: [7] },
            { args: [[1, 2]], expected: [1, 2] },
            { args: [[1, 2, 3]], expected: [1, 3, 2] },
            { args: [[5, 5, -1, 5, 0, 5]], expected: [5, 5, 5, 0, -1, 5] },
            { args: [range(0, 101)], expected: [...range(0, 50).flatMap((n) => [n, 100 - n]), 50] },
            { args: [range(0, 200)], expected: range(0, 100).flatMap((n) => [n, 199 - n]) },
        ],
    },
    "remove-nth-node-from-end-of-list": {
        name: "removeNthFromEnd",
        params: [{ name: "head", type: "list" }, { name: "n", type: "int" }],
        returns: "list",
        cases: [
            { args: [[5], 1], expected: [] },
            { args: [[1, 2], 1], expected: [1] },
            { args: [[3, 3, 3], 2], expected: [3, 3] },
            { args: [[7, 1, 2], 3], expected: [1, 2] },
            { args: [[1, -2, 1, 4], 3], expected: [1, 1, 4] },
            { args: [range(0, 200), 150], expected: [...range(0, 50), ...range(51, 200)] },
        ],
    },
    "add-two-numbers": {
        name: "addTwoNumbers",
        params: [{ name: "first", type: "list" }, { name: "second", type: "list" }],
        returns: "list",
        cases: [
            { args: [[0], [0]], expected: [0] },
            { args: [[5], [5]], expected: [0, 1] },
            { args: [[0], [3, 0, 7]], expected: [3, 0, 7] },
            { args: [[1], [9, 9, 9]], expected: [0, 0, 0, 1] },
            { args: [[2, 4, 6], [1, 3, 5]], expected: [3, 7, 1, 1] },
            { args: [nines(150), [1]], expected: [...zeros(150), 1] },
            { args: [nines(120), nines(120)], expected: [8, ...nines(119), 1] },
        ],
    },
    "find-the-duplicate-number": {
        name: "findDuplicate",
        params: [{ name: "nums", type: "int[]" }],
        returns: "int",
        cases: [
            { args: [[1, 1]], expected: 1 },
            { args: [[2, 2, 2]], expected: 2 },
            { args: [[1, 2, 3, 4, 4]], expected: 4 },
            { args: [[1, 4, 6, 3, 2, 5, 1]], expected: 1 },
            { args: [[6, 3, 6, 1, 6, 6, 4]], expected: 6 },
            { args: [[...range(1, 201), 137]], expected: 137 },
            { args: [[...range(1, 101), ...range(0, 100).map(() => 50)]], expected: 50 },
        ],
    },
    "least-recently-used-cache": classTests(
        "LRUCache",
        [{ name: "capacity", type: "int" }],
        [
            { name: "get", params: [{ name: "key", type: "int" }], returns: "int" },
            { name: "put", params: [{ name: "key", type: "int" }, { name: "value", type: "int" }], returns: null },
        ],
        [
            { args: [["LRUCache", "get"], [[3], [1]]], expected: [null, -1] },
            {
                args: [
                    ["LRUCache", "put", "put", "get", "put", "get", "get", "get"],
                    [[2], [1, 10], [2, 20], [1], [3, 30], [1], [2], [3]],
                ],
                expected: [null, null, null, 10, null, 10, -1, 30],
            },
            {
                args: [["LRUCache", "put", "put", "put", "get", "get"], [[2], [1, 1], [2, 2], [2, 5], [1], [2]]],
                expected: [null, null, null, null, 1, 5],
            },
            {
                args: [["LRUCache", "put", "get", "put", "get", "get"], [[2], [1, 1], [9], [2, 2], [1], [2]]],
                expected: [null, null, -1, null, 1, 2],
            },
            {
                args: [["LRUCache", "put", "get", "put", "put", "get", "get"], [[2], [0, 0], [0], [1, 0], [2, 3], [0], [1]]],
                expected: [null, null, 0, null, null, -1, 0],
            },
            {
                args: [
                    ["LRUCache", "put", "put", "put", "get", "put", "put", "get", "get", "get", "put", "get", "get", "get", "get"],
                    [[3], [1, 11], [2, 22], [3, 33], [2], [1, 44], [4, 55], [3], [1], [2], [5, 66], [4], [1], [2], [5]],
                ],
                expected: [null, null, null, null, 22, null, null, -1, 44, 22, null, -1, 44, 22, 66],
            },
            {
                args: [
                    ["LRUCache", ...range(0, 100).map(() => "put"), ...range(0, 100).map(() => "get")],
                    [[50], ...range(0, 100).map((n) => [n, 2 * n]), ...range(0, 100).map((n) => [n])],
                ],
                expected: [null, ...range(0, 100).map(() => null), ...range(0, 50).map(() => -1), ...range(50, 100).map((n) => 2 * n)],
            },
        ],
    ),
    "reverse-nodes-in-k-group": {
        name: "reverseKGroup",
        params: [{ name: "head", type: "list" }, { name: "k", type: "int" }],
        returns: "list",
        cases: [
            { args: [[1], 1], expected: [1] },
            { args: [[1, 2, 3], 1], expected: [1, 2, 3] },
            { args: [[1, 2, 3, 4, 5, 6], 3], expected: [3, 2, 1, 6, 5, 4] },
            { args: [[5, 5, -1, 0], 4], expected: [0, -1, 5, 5] },
            { args: [[1, 2, 3, 4, 5, 6, 7], 4], expected: [4, 3, 2, 1, 5, 6, 7] },
            { args: [range(0, 200), 3], expected: [...range(0, 66).flatMap((n) => [3 * n + 2, 3 * n + 1, 3 * n]), 198, 199] },
        ],
    },
    "rotate-image": {
        name: "rotate",
        params: [{ name: "image", type: "int[][]" }],
        returns: "int[][]",
        inPlace: true,
        cases: [
            { args: [[[7]]], expected: [[7]] },
            { args: [[[0, 0], [0, 1]]], expected: [[0, 0], [1, 0]] },
            { args: [[[-1, -2, -3], [0, 0, 0], [4, 4, 5]]], expected: [[4, 0, -1], [4, 0, -2], [5, 0, -3]] },
            {
                args: [[[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]]],
                expected: [[13, 9, 5, 1], [14, 10, 6, 2], [15, 11, 7, 3], [16, 12, 8, 4]],
            },
            {
                args: [[range(0, 5), range(5, 10), range(10, 15), range(15, 20), range(20, 25)]],
                expected: [[20, 15, 10, 5, 0], [21, 16, 11, 6, 1], [22, 17, 12, 7, 2], [23, 18, 13, 8, 3], [24, 19, 14, 9, 4]],
            },
            {
                args: [range(0, 12).map((n) => range(12 * n, 12 * n + 12))],
                expected: range(132, 144).map((n) => range(0, 12).map((m) => n - 12 * m)),
            },
        ],
    },
    "spiral-matrix": {
        name: "spiralOrder",
        params: [{ name: "grid", type: "int[][]" }],
        returns: "int[]",
        cases: [
            { args: [[[1]]], expected: [1] },
            { args: [[[1], [2], [3]]], expected: [1, 2, 3] },
            { args: [[[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]]], expected: [1, 2, 3, 6, 9, 12, 11, 10, 7, 4, 5, 8] },
            {
                args: [[[-1, 0, 0, 2], [5, 5, 5, 5], [3, -3, 3, -3], [9, 8, 7, 6]]],
                expected: [-1, 0, 0, 2, 5, -3, 6, 7, 8, 9, 3, 5, 5, 5, 3, -3],
            },
            {
                args: [[range(0, 6), range(6, 12), range(12, 18)]],
                expected: [0, 1, 2, 3, 4, 5, 11, 17, 16, 15, 14, 13, 12, 6, 7, 8, 9, 10],
            },
            { args: [[range(0, 100), range(100, 200)]], expected: [...range(0, 100), ...range(100, 200).reverse()] },
            { args: [range(0, 100).map((n) => [(200 - n) % 200, n + 1])], expected: range(0, 200) },
        ],
    },
    "set-matrix-zeroes": {
        name: "setZeroes",
        params: [{ name: "grid", type: "int[][]" }],
        returns: "int[][]",
        inPlace: true,
        cases: [
            { args: [[[0]]], expected: [[0]] },
            { args: [[[1, 2], [3, 4]]], expected: [[1, 2], [3, 4]] },
            { args: [[[4, 0, 6], [7, 8, 9], [1, 2, 3]]], expected: [[0, 0, 0], [7, 0, 9], [1, 0, 3]] },
            { args: [[[4, 5], [0, 6], [7, 8]]], expected: [[0, 5], [0, 0], [0, 8]] },
            { args: [[[1, 2, 3, 4], [5, 0, 7, 8], [9, 1, 2, 0]]], expected: [[1, 0, 3, 0], [0, 0, 0, 0], [0, 0, 0, 0]] },
            { args: [[[-1, 1000000000, -1000000000, 0], [-1, 1, -1000000000, 1000000000]]], expected: [[0, 0, 0, 0], [-1, 1, -1000000000, 0]] },
            {
                args: [range(0, 12).map((r) => range(20 * r - 107, 20 * r - 87))],
                expected: range(0, 12).map((r) => range(0, 20).map((c) => (r === 5 || c === 7 ? 0 : 20 * r + c - 107))),
            },
        ],
    },
    "happy-number": {
        name: "isHappy",
        params: [{ name: "n", type: "int" }],
        returns: "bool",
        cases: [
            { args: [1], expected: true },
            { args: [3], expected: false },
            { args: [7], expected: true },
            { args: [1111111], expected: true },
            { args: [1000000000], expected: true },
            { args: [1999999999], expected: false },
            { args: [2147483647], expected: false },
        ],
    },
    "plus-one": {
        name: "plusOne",
        params: [{ name: "digits", type: "int[]" }],
        returns: "int[]",
        cases: [
            { args: [[0]], expected: [1] },
            { args: [[9]], expected: [1, 0] },
            { args: [[1, 0, 0]], expected: [1, 0, 1] },
            { args: [[4, 9, 9, 9]], expected: [5, 0, 0, 0] },
            { args: [[9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 8, 7, 6, 5, 4, 3, 2, 1, 9]], expected: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 8, 7, 6, 5, 4, 3, 2, 2, 0] },
            { args: [nines(150)], expected: [1, ...zeros(150)] },
            { args: [[2, ...nines(149)]], expected: [3, ...zeros(149)] },
        ],
    },
    "power": {
        name: "power",
        params: [{ name: "base", type: "float" }, { name: "exponent", type: "int" }],
        returns: "float",
        cases: [
            { args: [3.5, 0], expected: 1 },
            { args: [0, 5], expected: 0 },
            { args: [-7.25, 1], expected: -7.25 },
            { args: [-2, 5], expected: -32 },
            { args: [-2, -3], expected: -0.125 },
            { args: [-1, 2147483647], expected: -1 },
            { args: [1.0000000001, 2000000000], expected: 1.221402778 },
            { args: [0.9999999, -20000000], expected: 7.389056830 },
        ],
    },
    "multiply-strings": {
        name: "multiply",
        params: [{ name: "first", type: "string" }, { name: "second", type: "string" }],
        returns: "string",
        cases: [
            { args: ["0", "0"], expected: "0" },
            { args: ["0", "98765432109876543210"], expected: "0" },
            { args: ["7", "8"], expected: "56" },
            { args: ["1000", "250"], expected: "250000" },
            { args: ["1", "304050607080901"], expected: "304050607080901" },
            { args: ["98765432109876543210", "90807"], expected: "8968592593601559259270470" },
            {
                args: ["9".repeat(150), "9".repeat(150)],
                expected: `${"9".repeat(149)}8${"0".repeat(149)}1`,
            },
        ],
    },
    "detect-squares": classTests(
        "DetectSquares",
        [],
        [
            { name: "add", params: [{ name: "point", type: "int[]" }], returns: null },
            { name: "count", params: [{ name: "point", type: "int[]" }], returns: "int" },
        ],
        [
            { args: [["DetectSquares", "count"], [[], [[1, 1]]]], expected: [null, 0] },
            { args: [["DetectSquares", "add", "add", "count"], [[], [[5, 5]], [[5, 5]], [[5, 5]]]], expected: [null, null, null, 0] },
            {
                args: [["DetectSquares", "add", "add", "add", "count"], [[], [[0, 0]], [[0, 2]], [[3, 0]], [[3, 2]]]],
                expected: [null, null, null, null, 0],
            },
            {
                args: [["DetectSquares", "add", "add", "add", "count"], [[], [[2, 0]], [[0, 2]], [[4, 2]], [[2, 4]]]],
                expected: [null, null, null, null, 0],
            },
            {
                args: [
                    ["DetectSquares", ...range(0, 8).map(() => "add"), "count", "count"],
                    [[], [[3, 5]], [[7, 5]], [[5, 3]], [[5, 7]], [[3, 3]], [[3, 7]], [[7, 3]], [[7, 7]], [[5, 5]], [[5, 5]]],
                ],
                expected: [null, ...range(0, 8).map(() => null), 4, 4],
            },
            {
                args: [
                    ["DetectSquares", "add", "add", "add", "add", "add", "add", "count", "add", "count"],
                    [[], [[2, 0]], [[2, 0]], [[0, 2]], [[0, 2]], [[0, 2]], [[0, 0]], [[2, 2]], [[0, 0]], [[2, 2]]],
                ],
                expected: [null, null, null, null, null, null, null, 6, null, 12],
            },
            {
                args: [
                    ["DetectSquares", ...range(0, 144).map(() => "add"), "count", "count", "count"],
                    [[], ...range(0, 12).flatMap((x) => range(0, 12).map((y) => [[x, y]])), [[0, 0]], [[6, 6]], [[12, 12]]],
                ],
                expected: [null, ...range(0, 144).map(() => null), 11, 21, 0],
            },
        ],
    ),
};
