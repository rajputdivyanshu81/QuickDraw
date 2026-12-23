/**
 * Coding problems for the DSA screen, from easy to hard. Candidates can read everything in this
 * file, so it must not hold hints, solutions or the name of a technique.
 */
export interface DsaExample {
    input: string;
    output: string;
    explanation: string;
}

export interface DsaProblem {
    id: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    description: string;
    examples: DsaExample[];
    constraints: string[];
}

export const DSA_PROBLEMS: DsaProblem[] = [
    {
        id: "two-sum",
        title: "Two Sum",
        difficulty: "Easy",
        description: "You get a list of whole numbers and a target. Find the two numbers that add up to the target and return their positions, counting from 0 and with the smaller position first.",
        examples: [
            { input: "nums = [4, 9, 1, 6], target = 7", output: "[2, 3]", explanation: "The numbers at positions 2 and 3 are 1 and 6, and 1 + 6 = 7." },
            { input: "nums = [5, 3, 5], target = 10", output: "[0, 2]", explanation: "The value 5 is in the list twice, so both can be used." },
        ],
        constraints: [
            "The list has 2 to 10,000 numbers, each from -1,000,000,000 to 1,000,000,000.",
            "Exactly one pair adds up to the target.",
            "The same position cannot be used twice.",
        ],
    },
    {
        id: "valid-brackets",
        title: "Valid Brackets",
        difficulty: "Easy",
        description: "A text holds only the brackets ( ) [ ] { }. Decide whether they are balanced: every opening bracket is closed by one of the same kind, and pairs are closed in the right order.",
        examples: [
            { input: 's = "{[]()}"', output: "true", explanation: "The square and the round pair are both closed before the curly pair around them." },
            { input: 's = "([)]"', output: "false", explanation: "The round bracket closes while the square one inside it is still open." },
        ],
        constraints: [
            "The text has 1 to 10,000 characters.",
            "It holds no spaces and no other characters.",
        ],
    },
    {
        id: "reverse-linked-list",
        title: "Reverse a Linked List",
        difficulty: "Easy",
        description: "You get the first node of a singly linked list. Turn the list around, so that it runs from the last node to the first, and return the new first node. The examples show each list as its values in order.",
        examples: [
            { input: "head = [3, 8, 5]", output: "[5, 8, 3]", explanation: "5 was the last node and is now the first. Each arrow points the other way." },
            { input: "head = []", output: "[]", explanation: "An empty list has nothing to turn around." },
        ],
        constraints: [
            "The list has 0 to 5,000 nodes.",
            "Change the arrows between the nodes. Do not copy the values into new nodes.",
        ],
    },
    {
        id: "longest-unique-substring",
        title: "Longest Substring Without Repeats",
        difficulty: "Medium",
        description: "Find the longest run of neighbouring characters in a text in which no character appears twice. Return its length.",
        examples: [
            { input: 's = "pwpkew"', output: "4", explanation: 'The run "pkew" has 4 different characters. Every longer run repeats a p or a w.' },
            { input: 's = "zzz"', output: "1", explanation: "Two neighbours are always the same, so one character is the best." },
        ],
        constraints: [
            "The text has 0 to 50,000 characters.",
            "It can hold letters, digits, spaces and symbols. Capital and small letters are different.",
        ],
    },
    {
        id: "group-anagrams",
        title: "Group Anagrams",
        difficulty: "Medium",
        description: "Two words are anagrams when they use exactly the same letters the same number of times. Put the words of a list into groups, so that each group holds all words that are anagrams of each other. Keep the order of the list: inside a group, and for the first word of each group.",
        examples: [
            { input: 'words = ["arc", "note", "car", "tone", "sun"]', output: '[["arc", "car"], ["note", "tone"], ["sun"]]', explanation: "No other word has the letters of sun, so it is a group by itself." },
            { input: 'words = ["aab", "abb", "aba"]', output: '[["aab", "aba"], ["abb"]]', explanation: "All three use a and b, but abb has only one a." },
        ],
        constraints: [
            "The list has 1 to 10,000 words of 1 to 100 characters each.",
            "Words use only the small letters a to z.",
            "The same word can be in the list more than once. Keep every copy.",
        ],
    },
    {
        id: "search-rotated-array",
        title: "Search a Rotated Array",
        difficulty: "Medium",
        description: "A list of different numbers was sorted from low to high. Then some numbers from its start, maybe none, were moved to its end without changing their order. Return the position of a target in this list, counting from 0, or -1 if it is not there.",
        examples: [
            { input: "nums = [15, 21, 2, 6, 9], target = 6", output: "3", explanation: "The sorted list was 2, 6, 9, 15, 21. In the list as it is now, 6 is at position 3." },
            { input: "nums = [30, 10, 20], target = 25", output: "-1", explanation: "25 is not in the list." },
        ],
        constraints: [
            "The list has 1 to 100,000 numbers, and no number appears twice.",
            "Looking at every number in turn is too slow.",
        ],
    },
    {
        id: "tree-level-order",
        title: "Binary Tree Level by Level",
        difficulty: "Medium",
        description: "Return the values of a binary tree one level at a time, starting at the root. Inside a level, go from left to right. The examples write a tree the same way, level by level, with null where a node has no child on that side.",
        examples: [
            { input: "root = [7, 4, 9, null, 5, 8]", output: "[[7], [4, 9], [5, 8]]", explanation: "4 has only a right child, 5. 9 has only a left child, 8. Both are on the third level." },
            { input: "root = [1, 2, null, 3]", output: "[[1], [2], [3]]", explanation: "Each node has one child at the left, so every level holds one value." },
        ],
        constraints: [
            "The tree has 0 to 2,000 nodes. An empty tree gives an empty list.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "count-islands",
        title: "Number of Islands",
        difficulty: "Medium",
        description: "A map is a grid of 1 for land and 0 for water. Pieces of land that touch at the top, bottom, left or right belong to the same island. Pieces that touch only at a corner do not. Count the islands.",
        examples: [
            { input: "grid = [[1, 1, 0], [0, 1, 0], [0, 0, 1]]", output: "2", explanation: "Three pieces at the top left are joined. The one at the bottom right touches them only at a corner." },
            { input: "grid = [[1, 0, 1], [1, 1, 1]]", output: "1", explanation: "The bottom row joins the two pieces at the top." },
        ],
        constraints: [
            "The grid has 1 to 300 rows and 1 to 300 columns.",
            "Everything outside the grid is water.",
        ],
    },
    {
        id: "course-schedule",
        title: "Course Schedule",
        difficulty: "Medium",
        description: "A school has courses numbered from 0. A pair [a, b] means that course b must be finished before course a can start. Decide whether one student can finish all of the courses.",
        examples: [
            { input: "courses = 3, pairs = [[1, 0], [2, 1]]", output: "true", explanation: "Taking the courses in the order 0, 1, 2 works." },
            { input: "courses = 3, pairs = [[0, 1], [1, 2], [2, 0]]", output: "false", explanation: "Course 0 needs 1, 1 needs 2 and 2 needs 0, so none of them can be the first." },
        ],
        constraints: [
            "There are 1 to 2,000 courses and up to 5,000 pairs.",
            "No pair appears twice.",
        ],
    },
    {
        id: "coin-change",
        title: "Coin Change",
        difficulty: "Medium",
        description: "You get the values of some coins and an amount. There are as many coins of each value as you like. Return the smallest number of coins that adds up to exactly the amount, or -1 if no coins do.",
        examples: [
            { input: "coins = [1, 4, 5], amount = 8", output: "2", explanation: "4 + 4 = 8, and no single coin is worth 8." },
            { input: "coins = [3, 6], amount = 10", output: "-1", explanation: "These coins only make multiples of 3." },
        ],
        constraints: [
            "There are 1 to 12 different coin values, each a whole number of at least 1.",
            "The amount is from 0 to 10,000. An amount of 0 needs 0 coins.",
        ],
    },
    {
        id: "merge-sorted-lists",
        title: "Merge Many Sorted Lists",
        difficulty: "Hard",
        description: "You get several linked lists, each sorted from low to high. Join them into one sorted linked list and return its first node. The examples show each list as its values in order.",
        examples: [
            { input: "lists = [[2, 6], [1, 6, 9], [4]]", output: "[1, 2, 4, 6, 6, 9]", explanation: "All six values are there in order. The 6 that is in two lists appears twice." },
            { input: "lists = [[], [5]]", output: "[5]", explanation: "An empty list adds nothing." },
        ],
        constraints: [
            "There are 0 to 10,000 lists, with up to 10,000 nodes in all of them together.",
            "Going through every list again for each value is too slow.",
        ],
    },
    {
        id: "trapped-rain-water",
        title: "Trapped Rain Water",
        difficulty: "Hard",
        description: "A row of walls stands side by side. Each number is the height of one wall, and each wall is 1 wide. After heavy rain, water stays wherever there is a higher wall on both sides. Return how much water stays.",
        examples: [
            { input: "heights = [3, 0, 1, 2]", output: "3", explanation: "Water rises to 2, the lower of the two outer walls. That leaves 2 above the wall of height 0 and 1 above the wall of height 1." },
            { input: "heights = [1, 2, 3]", output: "0", explanation: "There is never a higher wall at the left, so all of the water runs off." },
        ],
        constraints: [
            "There are 1 to 20,000 walls with heights from 0 to 100,000.",
            "Water runs off at both ends of the row.",
        ],
    },
];
