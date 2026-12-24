import { z } from 'zod';

/** The problems of the DSA screen. A test on the site keeps this in step with its texts. */
export const DSA_PROBLEM_IDS = [
    'add-two-numbers', 'alien-dictionary', 'balanced-binary-tree', 'best-time-to-buy-and-sell-stock',
    'best-time-to-buy-and-sell-stock-with-cooldown', 'binary-search', 'binary-tree-maximum-path-sum',
    'binary-tree-right-side-view', 'burst-balloons', 'car-fleet', 'cheapest-flights-within-k-stops',
    'climbing-stairs', 'clone-graph', 'coin-change', 'coin-change-ii', 'combination-sum', 'combination-sum-ii',
    'construct-binary-tree-from-preorder-and-inorder-traversal', 'container-with-most-water',
    'contains-duplicate', 'copy-list-with-random-pointer', 'count-good-nodes-in-binary-tree', 'count-islands',
    'counting-bits', 'course-schedule', 'course-schedule-ii', 'daily-temperatures', 'decode-ways',
    'design-add-and-search-words-data-structure', 'design-twitter', 'detect-squares', 'diameter-of-binary-tree',
    'distinct-subsequences', 'edit-distance', 'encode-decode-strings', 'evaluate-reverse-polish-notation',
    'find-median-from-data-stream', 'find-minimum-in-rotated-sorted-array', 'find-the-duplicate-number',
    'gas-station', 'generate-parentheses', 'graph-valid-tree', 'group-anagrams', 'hand-of-straights',
    'happy-number', 'house-robber', 'house-robber-ii', 'implement-trie-prefix-tree', 'insert-interval',
    'interleaving-string', 'invert-binary-tree', 'jump-game', 'jump-game-two', 'k-closest-points-to-origin',
    'koko-eating-bananas', 'kth-largest-element-in-a-stream', 'kth-largest-element-in-an-array',
    'kth-smallest-element-in-a-bst', 'largest-rectangle-in-histogram', 'last-stone-weight',
    'least-recently-used-cache', 'letter-combinations-of-a-phone-number', 'linked-list-cycle',
    'longest-common-subsequence', 'longest-consecutive-sequence', 'longest-increasing-path-in-a-matrix',
    'longest-increasing-subsequence', 'longest-palindromic-substring', 'longest-repeating-character-replacement',
    'longest-unique-substring', 'lowest-common-ancestor-of-a-binary-search-tree', 'max-area-of-island',
    'maximum-depth-of-binary-tree', 'maximum-product-subarray', 'maximum-subarray', 'median-of-two-sorted-arrays',
    'meeting-rooms', 'meeting-rooms-two', 'merge-intervals', 'merge-sorted-lists', 'merge-triplets',
    'merge-two-sorted-lists', 'min-cost-climbing-stairs', 'min-cost-to-connect-all-points', 'min-stack',
    'minimum-interval-for-each-query', 'minimum-window-substring', 'missing-number', 'multiply-strings',
    'n-queens', 'network-delay-time', 'non-overlapping-intervals', 'number-of-connected-components',
    'number-of-one-bits', 'pacific-atlantic-water-flow', 'palindrome-partitioning', 'palindromic-substrings',
    'partition-equal-subset-sum', 'partition-labels', 'permutation-in-string', 'permutations', 'plus-one',
    'power', 'product-except-self', 'reconstruct-itinerary', 'redundant-connection',
    'regular-expression-matching', 'remove-nth-node-from-end-of-list', 'reorder-list', 'reverse-bits',
    'reverse-integer', 'reverse-linked-list', 'reverse-nodes-in-k-group', 'rotate-image', 'rotting-oranges',
    'same-tree', 'search-matrix', 'search-rotated-array', 'serialize-and-deserialize-binary-tree',
    'set-matrix-zeroes', 'single-number', 'sliding-window-maximum', 'spiral-matrix', 'subsets', 'subsets-ii',
    'subtree-of-another-tree', 'sum-of-two-integers', 'surrounded-regions', 'swim-in-rising-water', 'target-sum',
    'task-scheduler', 'three-sum', 'time-based-key-value-store', 'top-frequent-elements', 'trapped-rain-water',
    'tree-level-order', 'two-sum', 'two-sum-sorted', 'unique-paths', 'valid-anagram', 'valid-brackets',
    'valid-palindrome', 'valid-parenthesis-string', 'valid-sudoku', 'validate-binary-search-tree',
    'walls-and-gates', 'word-break', 'word-ladder', 'word-search', 'word-search-ii',
] as const;
export type DsaProblemId = (typeof DSA_PROBLEM_IDS)[number];

/** Every language that can be run. */
const language = z.enum(['java', 'python', 'cpp', 'typescript']);

/** Body of PUT /dsa/progress/:problemId. Without a result it only remembers the board. */
export const DsaProgressSchema = z.object({
    /** The id or name of the room someone is in. */
    room: z.string().min(1).max(200),
    /** What Submit said. */
    result: z.object({ solved: z.boolean(), language }).optional()
});
export type SaveDsaProgress = z.infer<typeof DsaProgressSchema>;

/** What one person did with one problem. */
export interface DsaProgress {
    problemId: string;
    /** The last Submit. null when the problem was only opened. */
    triedAt: string | null;
    /** The first Submit that passed. It stays, whatever comes later. */
    solvedAt: string | null;
    /** Of the last Submit. */
    language: z.infer<typeof language> | null;
    /** Their own board for this problem, or null when there is none or it was deleted. */
    roomId: number | null;
}
