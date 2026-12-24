import type { DsaProblem } from "./types";

export const ARRAYS: DsaProblem[] = [
    {
        id: "contains-duplicate",
        title: "Contains Duplicate",
        difficulty: "Easy",
        description: "You get a list of whole numbers. Return true if any number is in the list more than once, and false if all of them are different.",
        examples: [
            { input: "nums = [8, 3, 5, 3]", output: "true", explanation: "The number 3 is in the list twice." },
            { input: "nums = [6, 2, 9]", output: "false", explanation: "Every number is there only once." },
        ],
        constraints: [
            "The list has 1 to 100,000 numbers, each from -1,000,000,000 to 1,000,000,000.",
        ],
    },
    {
        id: "valid-anagram",
        title: "Valid Anagram",
        difficulty: "Easy",
        description: "Two words are anagrams when they use exactly the same letters the same number of times. Decide whether two words are anagrams of each other.",
        examples: [
            { input: 'first = "stream", second = "master"', output: "true", explanation: "Both words use each of the letters a, e, m, r, s and t once." },
            { input: 'first = "book", second = "boot"', output: "false", explanation: "Only the first word has a k, and only the second has a t." },
        ],
        constraints: [
            "Each word has 1 to 50,000 characters.",
            "Words use only the small letters a to z.",
            "Two equal words count as anagrams.",
        ],
    },
    {
        id: "top-frequent-elements",
        title: "Top K Frequent Elements",
        difficulty: "Medium",
        description: "You get a list of whole numbers and a count. Return as many different numbers as the count says: the ones that are in the list most often. Return them in any order.",
        examples: [
            { input: "nums = [4, 7, 4, 9, 7, 4], count = 2", output: "[4, 7]", explanation: "4 is there three times and 7 twice. 9 is there only once." },
            { input: "nums = [5, 5, -1], count = 1", output: "[5]", explanation: "5 is there more often than -1." },
        ],
        constraints: [
            "The list has 1 to 100,000 numbers, each from -10,000 to 10,000.",
            "The count is at least 1 and never more than the number of different values in the list.",
            "There is always only one right choice of numbers.",
        ],
    },
    {
        id: "product-except-self",
        title: "Product of Array Except Self",
        difficulty: "Medium",
        description: "You get a list of whole numbers. Return a list of the same length, in which each position holds the product of all the numbers except the one at that position. Do not use division.",
        examples: [
            { input: "nums = [2, 5, 3]", output: "[15, 6, 10]", explanation: "The answers are 5 * 3, 2 * 3 and 2 * 5." },
            { input: "nums = [4, 0, -2]", output: "[0, -8, 0]", explanation: "Only the product without the 0 is not 0. It is 4 * -2 = -8." },
        ],
        constraints: [
            "The list has 2 to 100,000 numbers, each from -30 to 30.",
            "Whichever numbers of the list you multiply, the product fits into a 32-bit whole number.",
        ],
    },
    {
        id: "valid-sudoku",
        title: "Valid Sudoku",
        difficulty: "Medium",
        description: "A Sudoku board has 9 rows and 9 columns, and is split into 9 boxes of 3 rows and 3 columns. You get a board that may be only partly filled. Return true if no digit appears twice in any row, any column or any box, and false otherwise. Each text is one row, and a dot is an empty cell.",
        examples: [
            {
                input: 'board = ["1..4..7..", ".5..8..2.", "..9..3..6", "23....8..", "...8.1...", "..1....67", "3..6..9..", ".7..1..4.", "..2..5..8"]',
                output: "true",
                explanation: "No row, column or box holds the same digit twice.",
            },
            {
                input: 'board = ["..6......", "....2....", ".........", "7........", "..6...1..", ".........", "......3..", ".5.......", "........."]',
                output: "false",
                explanation: "The third column has a 6 in the first row and another one in the fifth.",
            },
        ],
        constraints: [
            "The board always has 9 texts of 9 characters, each a digit from 1 to 9 or a dot.",
            "Look only at the digits that are there. It does not matter whether the board can be solved.",
        ],
    },
    {
        id: "encode-decode-strings",
        title: "Encode and Decode Strings",
        difficulty: "Medium",
        description: "Write two functions. The first one, encode, turns a list of texts into one single text. The second one, decode, gets only that single text and returns the list that it was made from. You choose what the single text looks like. The examples show the list that goes into encode and the list that comes out of decode.",
        examples: [
            { input: 'texts = ["tea", "", "two words"]', output: '["tea", "", "two words"]', explanation: "All three texts come back in the same order, also the empty one." },
            { input: 'texts = [""]', output: '[""]', explanation: "A list with one empty text is not the same as an empty list." },
        ],
        constraints: [
            "The list has 0 to 200 texts of 0 to 300 characters each.",
            "The texts can hold any characters, such as digits, symbols, quotes, line breaks and emoji.",
            "Do not keep the list anywhere else, such as in a variable that both functions use.",
        ],
    },
    {
        id: "longest-consecutive-sequence",
        title: "Longest Consecutive Sequence",
        difficulty: "Medium",
        description: "You get a list of whole numbers in no special order. Find the longest row of numbers in which each one is exactly 1 more than the one before, such as 7, 8, 9. The numbers of the row can be anywhere in the list. Return how many numbers the row has.",
        examples: [
            { input: "nums = [12, 5, 3, 13, 4, 40]", output: "3", explanation: "The list holds 3, 4 and 5. The row 12, 13 is shorter." },
            { input: "nums = [20, 10, 20]", output: "1", explanation: "No number is 1 more than another one, so every row has one number." },
        ],
        constraints: [
            "The list has 0 to 100,000 numbers, each from -1,000,000,000 to 1,000,000,000.",
            "The same number can be in the list more than once, but it counts only once in a row.",
            "For an empty list the answer is 0.",
        ],
    },
    {
        id: "valid-palindrome",
        title: "Valid Palindrome",
        difficulty: "Easy",
        description: "Look only at the letters and digits of a text, and treat capital and small letters as the same. Return true if they read the same forwards and backwards, and false otherwise.",
        examples: [
            { input: 'text = "No, 2 on!"', output: "true", explanation: "The letters and digits are no2on, which is the same backwards." },
            { input: 'text = "Red rose"', output: "false", explanation: "The letters are redrose, but backwards they are esorder." },
        ],
        constraints: [
            "The text has 1 to 200,000 characters.",
            "It holds only the letters a to z and A to Z, digits, spaces and the symbols of an English keyboard.",
            "For a text without any letters and digits the answer is true.",
        ],
    },
    {
        id: "two-sum-sorted",
        title: "Two Sum II Input Array Is Sorted",
        difficulty: "Medium",
        description: "You get a list of whole numbers, sorted from low to high, and a target. Find the two numbers that add up to the target and return their positions, counting from 1 and with the smaller position first.",
        examples: [
            { input: "nums = [1, 4, 6, 9], target = 13", output: "[2, 4]", explanation: "The second number is 4 and the fourth is 9, and 4 + 9 = 13." },
            { input: "nums = [-3, -3, 5], target = -6", output: "[1, 2]", explanation: "The value -3 is in the list twice, so both can be used." },
        ],
        constraints: [
            "The list has 2 to 30,000 numbers, each from -1,000,000,000 to 1,000,000,000.",
            "Exactly one pair adds up to the target.",
            "The same position cannot be used twice.",
            "Use only a fixed amount of extra memory, however long the list is.",
        ],
    },
    {
        id: "three-sum",
        title: "3Sum",
        difficulty: "Medium",
        description: "You get a list of whole numbers. Find all groups of three numbers, from three different positions, that add up to 0. Two groups with the same three values count as one, so return it only once. Return the groups in any order, and the numbers inside a group in any order too.",
        examples: [
            { input: "nums = [-4, 1, 3, 0, -1]", output: "[[-4, 1, 3], [-1, 0, 1]]", explanation: "-4 + 1 + 3 = 0 and -1 + 0 + 1 = 0. No other three numbers add up to 0." },
            { input: "nums = [2, 2, -4, 2]", output: "[[-4, 2, 2]]", explanation: "There are three ways to pick two of the 2s, but they all give the same values." },
        ],
        constraints: [
            "The list has 3 to 3,000 numbers, each from -100,000 to 100,000.",
            "If there is no such group, return an empty list.",
        ],
    },
    {
        id: "container-with-most-water",
        title: "Container With Most Water",
        difficulty: "Medium",
        description: "Straight walls stand in a row, each 1 away from the next. A number is the height of one wall. Choose two walls as the sides of a container and take away all walls between them. The container is as wide as the distance between its two walls, and water fills it up to the lower one. Return the largest amount of water that a container can hold.",
        examples: [
            { input: "heights = [2, 7, 3, 1, 6]", output: "18", explanation: "The walls of height 7 and 6 are 3 apart. The lower one is 6 high, and 3 * 6 = 18." },
            { input: "heights = [1, 5, 5, 1]", output: "5", explanation: "The two walls in the middle hold 1 * 5 = 5. The two outer walls hold only 3 * 1 = 3." },
        ],
        constraints: [
            "There are 2 to 100,000 walls with heights from 0 to 10,000.",
            "The walls themselves take no space.",
        ],
    },
    {
        id: "best-time-to-buy-and-sell-stock",
        title: "Best Time to Buy and Sell Stock",
        difficulty: "Easy",
        description: "You get the price of a share for each day, in order. You may buy one share on one day and sell it on a later day. Return the largest profit you can make. If no sale makes a profit, do not buy and return 0.",
        examples: [
            { input: "prices = [6, 2, 5, 9, 4]", output: "7", explanation: "Buy for 2 on the second day and sell for 9 on the fourth." },
            { input: "prices = [8, 6, 3]", output: "0", explanation: "The price only falls, so it is best not to buy." },
        ],
        constraints: [
            "There are 1 to 100,000 prices, each from 0 to 10,000.",
        ],
    },
    {
        id: "longest-repeating-character-replacement",
        title: "Longest Repeating Character Replacement",
        difficulty: "Medium",
        description: "You get a text of capital letters. You may change some of its letters into any other capital letters, but not more letters than the number of changes allows. Return the length of the longest run of neighbouring letters that are all the same after your changes.",
        examples: [
            { input: 'text = "BAABA", changes = 1', output: "4", explanation: "Change the second B into an A. The text is then BAAAA and has four times A in a row." },
            { input: 'text = "ABC", changes = 0', output: "1", explanation: "Nothing can be changed, and no two neighbours are the same." },
        ],
        constraints: [
            "The text has 1 to 100,000 letters from A to Z.",
            "The number of changes is from 0 to the length of the text. You do not have to use all of them.",
        ],
    },
    {
        id: "permutation-in-string",
        title: "Permutation in String",
        difficulty: "Medium",
        description: "You get a word and a text. Return true if some neighbouring letters in the text are the letters of the word in any order, each used exactly as often as in the word. Otherwise return false.",
        examples: [
            { input: 'word = "pan", text = "snapped"', output: "true", explanation: "The text has nap in it, which uses the letters of pan." },
            { input: 'word = "too", text = "totem"', output: "false", explanation: "The letters tot come close, but they use t twice and o only once." },
        ],
        constraints: [
            "The word and the text have 1 to 10,000 characters each. The word can be longer than the text.",
            "Both use only the small letters a to z.",
        ],
    },
    {
        id: "minimum-window-substring",
        title: "Minimum Window Substring",
        difficulty: "Hard",
        description: "You get a text and some letters. Find the shortest run of neighbouring characters in the text that has all of the letters in it, in any order. A letter that is given more than once must be in the run at least that many times. Return the run. If there are several of the shortest length, return the one that starts first.",
        examples: [
            { input: 'text = "xaybzcab", letters = "abc"', output: '"cab"', explanation: "The last three characters have all three letters. No shorter run can." },
            { input: 'text = "moon", letters = "oom"', output: '"moo"', explanation: "The letter o is given twice, so mo is not enough." },
        ],
        constraints: [
            "The text and the letters have 1 to 100,000 characters each.",
            "Both use only the letters a to z and A to Z. Capital and small letters are different.",
            "If no run has all of the letters, return an empty text.",
        ],
    },
    {
        id: "sliding-window-maximum",
        title: "Sliding Window Maximum",
        difficulty: "Hard",
        description: "A window covers some neighbouring numbers of a list. Its size says how many. It starts at the beginning of the list and moves one position at a time until it reaches the end. Return the largest number in the window for each of its places, in order.",
        examples: [
            { input: "nums = [3, 1, 5, 2, 4, 0], size = 3", output: "[5, 5, 5, 4]", explanation: "The window covers 3 1 5, then 1 5 2, then 5 2 4 and at last 2 4 0." },
            { input: "nums = [-2, -7, -4], size = 2", output: "[-2, -4]", explanation: "The window covers -2 -7 and then -7 -4." },
        ],
        constraints: [
            "The list has 1 to 100,000 numbers, each from -10,000 to 10,000.",
            "The size is from 1 to the length of the list.",
        ],
    },
];
