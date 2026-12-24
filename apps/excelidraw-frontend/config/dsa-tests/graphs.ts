import { range, type ProblemTests } from "./types";

const EMPTY = 2147483647;
const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
const KEYS = [..."qwertyuiopasdfghjklzxcvbnm"];

const grid = (size: number, value: (row: number, column: number) => number) =>
    range(0, size).map((row) => range(0, size).map((column) => value(row, column)));

/** 1 on a path that winds through the whole grid from the top left corner, 0 beside it. */
const winding = (row: number, column: number) => (row % 2 === 0 || column === (row % 4 === 1 ? 14 : 0) ? 1 : 0);

const course = (at: number) => (at * 37 + 11) % 120;
const airport = (n: number) => `C${String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26))}`;

export const GRAPHS: Record<string, ProblemTests> = {
    "max-area-of-island": {
        name: "maxArea",
        params: [{ name: "grid", type: "int[][]" }],
        returns: "int",
        cases: [
            { args: [[[1]]], expected: 1 },
            { args: [[[0]]], expected: 0 },
            { args: [[[1, 0, 1], [0, 1, 0], [1, 0, 1]]], expected: 1 },
            { args: [[[1, 1, 1], [1, 0, 1], [1, 1, 1]]], expected: 8 },
            { args: [[[1, 1, 0, 1, 1, 1]]], expected: 3 },
            { args: [[[0, 0, 1, 0], [1, 0, 1, 1], [1, 0, 0, 1], [1, 1, 1, 1]]], expected: 10 },
            { args: [grid(15, winding)], expected: 127 },
        ],
    },
    "pacific-atlantic-water-flow": {
        name: "reachBothOceans",
        params: [{ name: "heights", type: "int[][]" }],
        returns: "int[][]",
        anyOrder: "outer",
        cases: [
            { args: [[[5]]], expected: [[0, 0]] },
            { args: [[[3, 1, 2]]], expected: [[0, 0], [0, 1], [0, 2]] },
            { args: [[[1, 1], [1, 1], [1, 1]]], expected: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]] },
            { args: [[[9, 9, 9], [9, 1, 9], [9, 9, 9]]], expected: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1], [2, 2]] },
            { args: [[[1, 2, 1], [2, 9, 2], [1, 2, 1]]], expected: [[0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1]] },
            { args: [[[1, 9, 9, 1], [9, 5, 9, 9], [9, 4, 3, 9], [9, 9, 2, 1]]], expected: [[0, 1], [0, 2], [0, 3], [1, 0], [1, 2], [1, 3], [2, 0], [2, 3], [3, 0], [3, 1]] },
            { args: [grid(15, (r, c) => r + c)], expected: [...range(0, 15).map((c) => [14, c]), ...range(0, 14).map((r) => [r, 14])] },
        ],
    },
    "surrounded-regions": {
        name: "fillSurrounded",
        params: [{ name: "board", type: "int[][]" }],
        returns: "int[][]",
        inPlace: true,
        cases: [
            { args: [[[1]]], expected: [[1]] },
            { args: [[[1, 1], [1, 1], [0, 1]]], expected: [[1, 1], [1, 1], [0, 1]] },
            { args: [[[0, 0, 0], [0, 1, 0], [0, 0, 0]]], expected: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
            { args: [[[1, 0, 0], [0, 1, 0], [0, 0, 0]]], expected: [[1, 0, 0], [0, 0, 0], [0, 0, 0]] },
            { args: [[[1, 1, 1], [1, 1, 1], [1, 1, 1]]], expected: [[1, 1, 1], [1, 1, 1], [1, 1, 1]] },
            {
                args: [[[0, 0, 0, 0, 0], [0, 1, 1, 1, 0], [0, 0, 0, 1, 0], [0, 1, 0, 1, 0], [0, 0, 0, 1, 0]]],
                expected: [[0, 0, 0, 0, 0], [0, 1, 1, 1, 0], [0, 0, 0, 1, 0], [0, 0, 0, 1, 0], [0, 0, 0, 1, 0]],
            },
            {
                args: [grid(15, (r, c) => 1 - (Math.min(r, c, 14 - r, 14 - c) % 2))],
                expected: grid(15, (r, c) => (Math.min(r, c, 14 - r, 14 - c) === 0 ? 1 : 0)),
            },
        ],
    },
    "rotting-oranges": {
        name: "minutesToRot",
        params: [{ name: "grid", type: "int[][]" }],
        returns: "int",
        cases: [
            { args: [[[0]]], expected: 0 },
            { args: [[[1]]], expected: -1 },
            { args: [[[2, 2], [0, 2]]], expected: 0 },
            { args: [[[2, 1, 1, 1, 1, 2]]], expected: 2 },
            { args: [[[2, 0], [0, 1]]], expected: -1 },
            { args: [[[1, 1, 1], [1, 2, 1], [1, 1, 1]]], expected: 2 },
            { args: [[[1, 1, 1, 2], [1, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 1]]], expected: 9 },
            { args: [grid(15, (r, c) => (r + c === 0 ? 2 : winding(r, c)))], expected: 126 },
        ],
    },
    "walls-and-gates": {
        name: "fillDistances",
        params: [{ name: "rooms", type: "int[][]" }],
        returns: "int[][]",
        inPlace: true,
        cases: [
            { args: [[[0]]], expected: [[0]] },
            { args: [[[EMPTY, -1], [EMPTY, EMPTY]]], expected: [[EMPTY, -1], [EMPTY, EMPTY]] },
            { args: [[[0, EMPTY, EMPTY, EMPTY, 0]]], expected: [[0, 1, 2, 1, 0]] },
            { args: [[[EMPTY, EMPTY, EMPTY], [EMPTY, -1, EMPTY], [EMPTY, EMPTY, 0]]], expected: [[4, 3, 2], [3, -1, 1], [2, 1, 0]] },
            {
                args: [[[0, EMPTY, EMPTY], [-1, -1, EMPTY], [EMPTY, EMPTY, EMPTY], [EMPTY, -1, -1], [EMPTY, EMPTY, EMPTY]]],
                expected: [[0, 1, 2], [-1, -1, 3], [6, 5, 4], [7, -1, -1], [8, 9, 10]],
            },
            {
                args: [grid(12, (r, c) => (r + c) % 22 === 0 ? 0 : EMPTY)],
                expected: grid(12, (r, c) => Math.min(r + c, 22 - r - c)),
            },
        ],
    },
    "course-schedule-ii": {
        name: "courseOrder",
        params: [{ name: "courses", type: "int" }, { name: "pairs", type: "int[][]" }],
        returns: "int[]",
        cases: [
            { args: [1, []], expected: [0] },
            { args: [2, [[0, 1]]], expected: [1, 0] },
            { args: [2, [[0, 1], [1, 0]]], expected: [] },
            { args: [4, [[1, 3], [0, 1], [2, 0], [2, 3], [0, 3]]], expected: [3, 1, 0, 2] },
            { args: [5, [[1, 0], [2, 1], [3, 2], [2, 4], [4, 3]]], expected: [] },
            { args: [5, [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [1, 4]]], expected: [4, 3, 2, 1, 0] },
            {
                args: [120, [...range(1, 120).map((n) => [course(n), course(n - 1)]), ...range(5, 120).map((n) => [course(n), course(n - 5)])]],
                expected: range(0, 120).map(course),
            },
        ],
    },
    "redundant-connection": {
        name: "extraCable",
        params: [{ name: "cables", type: "int[][]" }],
        returns: "int[]",
        cases: [
            { args: [[[1, 2], [2, 3], [1, 3]]], expected: [1, 3] },
            { args: [[[1, 2], [1, 3], [2, 3], [3, 4]]], expected: [2, 3] },
            { args: [[[4, 1], [3, 1], [4, 3], [2, 4]]], expected: [4, 3] },
            { args: [[[3, 4], [1, 2], [2, 4], [3, 5], [2, 5]]], expected: [2, 5] },
            { args: [[[6, 5], [2, 1], [4, 5], [6, 4], [1, 3], [3, 4]]], expected: [6, 4] },
            { args: [range(1, 151).map((n) => [n, (n % 150) + 1])], expected: [150, 1] },
            { args: [[...range(1, 100).map((n) => [n, n + 1]), [100, 60], ...range(100, 150).map((n) => [n, n + 1])]], expected: [100, 60] },
        ],
    },
    "number-of-connected-components": {
        name: "countComponents",
        params: [{ name: "nodes", type: "int" }, { name: "edges", type: "int[][]" }],
        returns: "int",
        cases: [
            { args: [1, []], expected: 1 },
            { args: [5, []], expected: 5 },
            { args: [4, [[0, 1], [1, 2], [2, 0]]], expected: 2 },
            { args: [6, [[5, 4], [4, 3], [0, 1]]], expected: 3 },
            { args: [6, [[0, 1], [2, 3], [4, 5], [5, 0], [3, 4]]], expected: 1 },
            { args: [7, [[6, 0], [0, 3], [3, 6], [1, 5], [5, 2], [2, 1]]], expected: 3 },
            { args: [200, range(0, 195).map((n) => [n + 5, n])], expected: 5 },
        ],
    },
    "graph-valid-tree": {
        name: "isTree",
        params: [{ name: "nodes", type: "int" }, { name: "edges", type: "int[][]" }],
        returns: "bool",
        cases: [
            { args: [1, []], expected: true },
            { args: [2, []], expected: false },
            { args: [2, [[1, 0]]], expected: true },
            { args: [3, [[0, 1], [1, 2], [2, 0]]], expected: false },
            { args: [4, [[1, 2], [2, 3], [3, 1]]], expected: false },
            { args: [5, [[0, 1], [0, 2], [3, 4]]], expected: false },
            { args: [6, [[0, 3], [1, 3], [3, 4], [2, 4], [4, 5]]], expected: true },
            { args: [200, range(1, 200).map((n) => [n, n >> 1])], expected: true },
        ],
    },
    "word-ladder": {
        name: "ladderLength",
        params: [{ name: "start", type: "string" }, { name: "target", type: "string" }, { name: "words", type: "string[]" }],
        returns: "int",
        cases: [
            { args: ["a", "c", ["a", "b", "c"]], expected: 2 },
            { args: ["cat", "dog", ["cot", "cog", "dot"]], expected: 0 },
            { args: ["cat", "dog", ["cot", "dog", "dig", "cat"]], expected: 0 },
            { args: ["lead", "gold", ["golf", "load", "goad", "gold", "lead"]], expected: 4 },
            { args: ["aa", "zz", LETTERS.slice(1).flatMap((c, i) => [c + LETTERS[i], c + c]).reverse()], expected: 51 },
            {
                args: ["aaaaaaa", "bbbbbbb", range(0, 128).map((n) => [...n.toString(2).padStart(7, "0")].map((bit) => LETTERS[+bit]).join(""))],
                expected: 8,
            },
        ],
    },
    "reconstruct-itinerary": {
        name: "findTrip",
        params: [{ name: "tickets", type: "string[][]" }],
        returns: "string[]",
        cases: [
            { args: [[["JFK", "ABC"]]], expected: ["JFK", "ABC"] },
            { args: [[["JFK", "LIS"], ["LIS", "JFK"], ["JFK", "LIS"], ["LIS", "JFK"]]], expected: ["JFK", "LIS", "JFK", "LIS", "JFK"] },
            { args: [[["ROM", "ACC"], ["JFK", "ROM"], ["ROM", "CAI"], ["CAI", "ROM"]]], expected: ["JFK", "ROM", "CAI", "ROM", "ACC"] },
            {
                args: [[["JFK", "DEL"], ["DEL", "JFK"], ["JFK", "BOM"], ["BOM", "DEL"], ["DEL", "BOM"]]],
                expected: ["JFK", "BOM", "DEL", "JFK", "DEL", "BOM"],
            },
            {
                args: [[["JFK", "OSL"], ["JFK", "CDG"], ["OSL", "CDG"], ["CDG", "JFK"], ["CDG", "OSL"]]],
                expected: ["JFK", "CDG", "JFK", "OSL", "CDG", "OSL"],
            },
            {
                args: [[["JFK", "AAA"], ...range(0, 60).flatMap((n) => [[airport(n), "JFK"], ["JFK", airport(n)]]).reverse()]],
                expected: [...range(0, 60).flatMap((n) => ["JFK", airport(n)]), "JFK", "AAA"],
            },
        ],
    },
    "min-cost-to-connect-all-points": {
        name: "connectCost",
        params: [{ name: "points", type: "int[][]" }],
        returns: "int",
        cases: [
            { args: [[[7, -7]]], expected: 0 },
            { args: [[[3, -4], [-2, 1]]], expected: 10 },
            { args: [[[0, 0], [0, 1], [10, 0], [10, 1], [5, 0]]], expected: 12 },
            { args: [[[-100000, -100000], [100000, 100000], [-100000, 100000], [100000, -100000]]], expected: 600000 },
            { args: [range(0, 144).map((n) => (n * 37) % 144).map((n) => [(n % 12) * 3, Math.floor(n / 12) * 3])], expected: 429 },
            { args: [range(0, 120).map((n) => [((n * 37) % 101) - 50, ((n * 53) % 97) - 48])], expected: 687 },
        ],
    },
    "network-delay-time": {
        name: "signalTime",
        params: [{ name: "times", type: "int[][]" }, { name: "nodes", type: "int" }, { name: "start", type: "int" }],
        returns: "int",
        cases: [
            { args: [[], 1, 1], expected: 0 },
            { args: [[[1, 2, 5]], 2, 2], expected: -1 },
            { args: [[[1, 2, 9], [1, 3, 2], [3, 2, 3]], 3, 1], expected: 5 },
            { args: [[[1, 2, 1], [2, 3, 1], [3, 1, 1], [1, 4, 10], [3, 4, 2]], 4, 2], expected: 3 },
            { args: [[[2, 1, 0], [1, 3, 0], [2, 3, 4]], 3, 2], expected: 0 },
            { args: [[[1, 2, 1], [2, 1, 1], [3, 4, 1], [4, 3, 1]], 4, 3], expected: -1 },
            { args: [range(0, 40).flatMap((a) => [1, 2, 5, 9].map((jump) => [a + 1, ((a + jump) % 40) + 1, (a * jump * 17) % 60 + 1])), 40, 8], expected: 119 },
        ],
    },
    "swim-in-rising-water": {
        name: "earliestTime",
        params: [{ name: "grid", type: "int[][]" }],
        returns: "int",
        cases: [
            { args: [[[0]]], expected: 0 },
            { args: [[[3, 2], [1, 0]]], expected: 3 },
            { args: [[[0, 1], [3, 2]]], expected: 2 },
            { args: [[[0, 1, 2, 3], [15, 14, 13, 4], [8, 7, 6, 5], [9, 10, 11, 12]]], expected: 12 },
            { args: [[[0, 20, 5, 6, 7], [1, 21, 4, 22, 8], [2, 23, 3, 24, 9], [13, 14, 19, 18, 10], [15, 16, 17, 11, 12]]], expected: 17 },
            { args: [grid(12, (r, c) => ((r * 12 + c) * 37 + 5) % 144)], expected: 113 },
        ],
    },
    "alien-dictionary": {
        name: "letterOrder",
        params: [{ name: "words", type: "string[]" }],
        returns: "string",
        cases: [
            { args: [["z"]], expected: "z" },
            { args: [["b", "a", "aa", "aa"]], expected: "ba" },
            { args: [["abc", "ab"]], expected: "" },
            { args: [["a", "b", "a"]], expected: "" },
            { args: [["cb", "aa", "bc"]], expected: "cab" },
            { args: [["ow", "om", "wo", "mo"]], expected: "owm" },
            { args: [["xy", "yz", "zx", "xx"]], expected: "" },
            { args: [KEYS.flatMap((a) => KEYS.slice(0, 6).map((b) => a + b))], expected: KEYS.join("") },
        ],
    },
    "cheapest-flights-within-k-stops": {
        name: "cheapestTrip",
        params: [
            { name: "cities", type: "int" }, { name: "flights", type: "int[][]" }, { name: "start", type: "int" },
            { name: "target", type: "int" }, { name: "stops", type: "int" },
        ],
        returns: "int",
        cases: [
            { args: [2, [[0, 1, 70]], 0, 1, 0], expected: 70 },
            { args: [2, [[0, 1, 70]], 1, 0, 1], expected: -1 },
            { args: [4, [[0, 1, 1], [1, 2, 1], [0, 2, 5], [2, 3, 1]], 0, 3, 1], expected: 6 },
            { args: [4, [[0, 1, 10], [1, 2, 10], [2, 3, 10], [0, 3, 100]], 0, 3, 1], expected: 100 },
            { args: [4, [[0, 1, 10], [1, 2, 10], [2, 3, 10], [0, 3, 100]], 0, 3, 2], expected: 30 },
            { args: [3, [[0, 1, 5], [1, 0, 5], [1, 2, 500], [0, 2, 600]], 0, 2, 2], expected: 505 },
            { args: [40, range(0, 40).flatMap((a) => [1, 3, 7, 11].map((jump) => [a, (a + jump) % 40, jump * jump * 10 + (a * 13) % 17])), 0, 39, 6], expected: 2582 },
        ],
    },
};
