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

/** Longer answers are not kept. Even the longest real ones are far shorter. */
export const MAX_SUBMISSION_CHARS = 20_000;
/** How many answers are kept for one problem. */
export const MAX_SUBMISSIONS = 20;

const count = z.number().int().min(0).max(1000);

/** Body of PUT /dsa/progress/:problemId. */
export const DsaProgressSchema = z.object({
    /** The id or name of the room someone is in. */
    room: z.string().min(1).max(200),
    /** What Submit said. */
    result: z.object({
        solved: z.boolean(),
        language,
        /** The date where the person is, for their streak. */
        day: z.iso.date().optional(),
        /** What they handed in. The id is new for every Submit and the same when it is sent again. */
        submission: z.object({ id: z.uuid(), code: z.string().min(1).max(MAX_SUBMISSION_CHARS), passed: count, total: count }).optional()
    })
        .refine(({ solved, submission: s }) => !s || (s.passed <= s.total && (!solved || (s.total > 0 && s.passed === s.total))))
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
    /** Where their code for this problem is kept, or null when they never opened it. */
    roomId: number | null;
}

/** GET /dsa/progress */
export interface DsaProgressList {
    progress: DsaProgress[];
    /** The dates on which they pressed Submit, newest first. */
    days: string[];
}

/** An earlier Submit, in the list. The code is asked for apart. */
export interface DsaSubmission {
    id: string;
    language: z.infer<typeof language>;
    passed: number;
    /** 0 when the code did not compile. */
    total: number;
    accepted: boolean;
    createdAt: string;
}
