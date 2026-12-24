import type { DsaProblemId } from "@repo/common/dsa";

/**
 * Only for the problems page, where people practise alone. A topic often names the technique,
 * so it is not part of a problem and is never shown in a room.
 */
export const DSA_TOPICS = {
    "Arrays and hashing": [
        "contains-duplicate", "valid-anagram", "two-sum", "group-anagrams", "top-frequent-elements",
        "product-except-self", "valid-sudoku", "encode-decode-strings", "longest-consecutive-sequence",
    ],
    "Two pointers": [
        "valid-palindrome", "two-sum-sorted", "three-sum", "container-with-most-water", "trapped-rain-water",
    ],
    "Sliding window": [
        "best-time-to-buy-and-sell-stock", "longest-unique-substring", "longest-repeating-character-replacement",
        "permutation-in-string", "minimum-window-substring", "sliding-window-maximum",
    ],
    "Stack": [
        "valid-brackets", "min-stack", "evaluate-reverse-polish-notation", "generate-parentheses",
        "daily-temperatures", "car-fleet", "largest-rectangle-in-histogram",
    ],
    "Binary search": [
        "binary-search", "search-matrix", "koko-eating-bananas", "find-minimum-in-rotated-sorted-array",
        "search-rotated-array", "time-based-key-value-store", "median-of-two-sorted-arrays",
    ],
    "Linked list": [
        "reverse-linked-list", "merge-two-sorted-lists", "linked-list-cycle", "reorder-list",
        "remove-nth-node-from-end-of-list", "copy-list-with-random-pointer", "add-two-numbers",
        "find-the-duplicate-number", "least-recently-used-cache", "merge-sorted-lists", "reverse-nodes-in-k-group",
    ],
    "Trees": [
        "invert-binary-tree", "maximum-depth-of-binary-tree", "diameter-of-binary-tree", "balanced-binary-tree",
        "same-tree", "subtree-of-another-tree", "lowest-common-ancestor-of-a-binary-search-tree", "tree-level-order",
        "binary-tree-right-side-view", "count-good-nodes-in-binary-tree", "validate-binary-search-tree",
        "kth-smallest-element-in-a-bst", "construct-binary-tree-from-preorder-and-inorder-traversal",
        "binary-tree-maximum-path-sum", "serialize-and-deserialize-binary-tree",
    ],
    "Tries": [
        "implement-trie-prefix-tree", "design-add-and-search-words-data-structure", "word-search-ii",
    ],
    "Heap": [
        "kth-largest-element-in-a-stream", "last-stone-weight", "k-closest-points-to-origin",
        "kth-largest-element-in-an-array", "task-scheduler", "design-twitter", "find-median-from-data-stream",
    ],
    "Backtracking": [
        "subsets", "combination-sum", "permutations", "subsets-ii", "combination-sum-ii", "word-search",
        "palindrome-partitioning", "letter-combinations-of-a-phone-number", "n-queens",
    ],
    "Graphs": [
        "count-islands", "max-area-of-island", "clone-graph", "walls-and-gates", "rotting-oranges",
        "pacific-atlantic-water-flow", "surrounded-regions", "course-schedule", "course-schedule-ii",
        "graph-valid-tree", "number-of-connected-components", "redundant-connection", "word-ladder",
    ],
    "Advanced graphs": [
        "reconstruct-itinerary", "min-cost-to-connect-all-points", "network-delay-time", "swim-in-rising-water",
        "alien-dictionary", "cheapest-flights-within-k-stops",
    ],
    "Dynamic programming, one dimension": [
        "climbing-stairs", "min-cost-climbing-stairs", "house-robber", "house-robber-ii",
        "longest-palindromic-substring", "palindromic-substrings", "decode-ways", "coin-change",
        "maximum-product-subarray", "word-break", "longest-increasing-subsequence", "partition-equal-subset-sum",
    ],
    "Dynamic programming, two dimensions": [
        "unique-paths", "longest-common-subsequence", "best-time-to-buy-and-sell-stock-with-cooldown",
        "coin-change-ii", "target-sum", "interleaving-string", "longest-increasing-path-in-a-matrix",
        "distinct-subsequences", "edit-distance", "burst-balloons", "regular-expression-matching",
    ],
    "Greedy": [
        "maximum-subarray", "jump-game", "jump-game-two", "gas-station", "hand-of-straights", "merge-triplets",
        "partition-labels", "valid-parenthesis-string",
    ],
    "Intervals": [
        "insert-interval", "merge-intervals", "non-overlapping-intervals", "meeting-rooms", "meeting-rooms-two",
        "minimum-interval-for-each-query",
    ],
    "Maths and geometry": [
        "rotate-image", "spiral-matrix", "set-matrix-zeroes", "happy-number", "plus-one", "power", "multiply-strings",
        "detect-squares",
    ],
    "Bits": [
        "single-number", "number-of-one-bits", "counting-bits", "reverse-bits", "missing-number",
        "sum-of-two-integers", "reverse-integer",
    ],
} satisfies Record<string, DsaProblemId[]>;

export type DsaTopic = keyof typeof DSA_TOPICS;

const topics = new Map(Object.entries(DSA_TOPICS).flatMap(([topic, ids]) => ids.map((id): [string, DsaTopic] => [id, topic as DsaTopic])));
export const topicOf = (problemId: string) => topics.get(problemId);
