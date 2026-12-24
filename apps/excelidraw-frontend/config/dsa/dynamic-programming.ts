import type { DsaProblem } from "./types";

export const DYNAMIC_PROGRAMMING: DsaProblem[] = [
    {
        id: "climbing-stairs",
        title: "Climbing Stairs",
        difficulty: "Easy",
        description: "You climb a staircase with the given number of steps. Each move takes you up 1 step or 2 steps. Return in how many different ways you can get from the floor to exactly the last step. Two ways are different when their moves are not the same in the same order.",
        examples: [
            { input: "steps = 5", output: "8", explanation: "There is 1 way with only single steps, 4 ways with one double step and 3 ways with two double steps." },
            { input: "steps = 1", output: "1", explanation: "One single step is the only way." },
        ],
        constraints: [
            "There are 1 to 40 steps.",
        ],
    },
    {
        id: "min-cost-climbing-stairs",
        title: "Min Cost Climbing Stairs",
        difficulty: "Easy",
        description: "Each step of a staircase has a cost. You pay it when you stand on the step, and may then go up 1 step or 2 steps. You can start on the step at position 0 or on the step at position 1. The top is just after the last step and costs nothing. Return the lowest total cost to reach the top.",
        examples: [
            { input: "costs = [5, 2, 7, 3]", output: "5", explanation: "Start at position 1 and pay 2, go up 2 steps and pay 3, then go up 1 step to the top." },
            { input: "costs = [4, 1, 1, 9, 1]", output: "3", explanation: "Stand on the steps at positions 1, 2 and 4, which cost 1 each." },
        ],
        constraints: [
            "There are 2 to 1,000 steps.",
            "Each cost is a whole number from 0 to 1,000.",
        ],
    },
    {
        id: "house-robber",
        title: "House Robber",
        difficulty: "Medium",
        description: "A thief walks along a row of houses and knows how much money is in each one. An alarm goes off when two houses next to each other are robbed in the same night. Return the most money the thief can take without an alarm.",
        examples: [
            { input: "money = [6, 1, 2, 9]", output: "15", explanation: "The first and the last house are not next to each other, and 6 + 9 = 15." },
            { input: "money = [4, 10, 5]", output: "10", explanation: "The house in the middle has more than the two others together, which have 9." },
        ],
        constraints: [
            "There are 1 to 1,000 houses.",
            "Each house has from 0 to 1,000 in it.",
        ],
    },
    {
        id: "house-robber-ii",
        title: "House Robber II",
        difficulty: "Medium",
        description: "The houses of a street stand in a circle, so the last house is next to the first one. You get the money in each house, in order. An alarm goes off when two houses next to each other are robbed in the same night. Return the most money a thief can take without an alarm.",
        examples: [
            { input: "money = [5, 1, 1, 6]", output: "7", explanation: "The houses with 5 and 6 are next to each other in the circle. The second house with 1 and the last house with 6 give 7." },
            { input: "money = [4, 9, 4]", output: "9", explanation: "In a circle of three, every house is next to both others, so only one can be robbed." },
        ],
        constraints: [
            "There are 1 to 1,000 houses. If there is only one, it can be robbed.",
            "Each house has from 0 to 1,000 in it.",
        ],
    },
    {
        id: "longest-palindromic-substring",
        title: "Longest Palindromic Substring",
        difficulty: "Medium",
        description: "A palindrome reads the same forwards and backwards. Find the longest run of neighbouring characters in a text that is a palindrome, and return it. If several are the longest, return the one that starts first.",
        examples: [
            { input: 'text = "xabbay"', output: '"abba"', explanation: "abba is the same from both sides. No longer part of the text is." },
            { input: 'text = "noonpeep"', output: '"noon"', explanation: "noon and peep both have 4 characters, and noon starts first." },
        ],
        constraints: [
            "The text has 1 to 1,000 characters.",
            "It holds only letters and digits. Capital and small letters are different.",
        ],
    },
    {
        id: "palindromic-substrings",
        title: "Palindromic Substrings",
        difficulty: "Medium",
        description: "A palindrome reads the same forwards and backwards. Count the runs of neighbouring characters in a text that are palindromes. A single character is one too. Runs at different places count separately, even when they hold the same characters.",
        examples: [
            { input: 'text = "noon"', output: "6", explanation: "The four single letters, oo in the middle, and the whole text." },
            { input: 'text = "sun"', output: "3", explanation: "Only the three single letters are palindromes." },
        ],
        constraints: [
            "The text has 1 to 1,000 characters.",
            "It holds only the small letters a to z.",
        ],
    },
    {
        id: "decode-ways",
        title: "Decode Ways",
        difficulty: "Medium",
        description: "A message of capital letters was turned into digits: A became 1, B became 2, and so on up to Z, which became 26. The numbers were written one after the other without any space. Return how many different messages could have given these digits. If there is none, return 0. No letter gives a number that starts with 0, so 06 is not a letter.",
        examples: [
            { input: 'digits = "1123"', output: "5", explanation: "The digits can be cut as 1 1 2 3, as 11 2 3, as 1 12 3, as 1 1 23 or as 11 23." },
            { input: 'digits = "2051"', output: "1", explanation: "The 0 only makes sense in 20, so the one way to cut is 20 5 1." },
        ],
        constraints: [
            "There are 1 to 100 characters, all of them digits from 0 to 9.",
            "No part of the digits stands for more than 2,000,000,000 messages.",
        ],
    },
    {
        id: "maximum-product-subarray",
        title: "Maximum Product Subarray",
        difficulty: "Medium",
        description: "You get a list of whole numbers. Choose a run of neighbouring numbers, at least one, so that multiplying them all gives the largest result. Return this result.",
        examples: [
            { input: "nums = [2, -5, 3, -1]", output: "30", explanation: "Multiplying all four numbers gives 30, because the two minus signs cancel out." },
            { input: "nums = [4, -1, 6, 0, 5]", output: "6", explanation: "The 6 by itself is best. Every longer run with it also has the -1 or the 0." },
        ],
        constraints: [
            "The list has 1 to 20,000 numbers, each from -10 to 10.",
            "Multiplying the numbers of any run gives a result from -2,000,000,000 to 2,000,000,000.",
        ],
    },
    {
        id: "word-break",
        title: "Word Break",
        difficulty: "Medium",
        description: "You get a text without spaces and a list of words. Decide whether the text can be cut into pieces so that every piece is a word from the list. A word can be used more than once, and not every word has to be used.",
        examples: [
            { input: 'text = "redcarred", words = ["red", "car"]', output: "true", explanation: "The pieces are red, car and red." },
            { input: 'text = "carpets", words = ["carp", "car", "pet"]', output: "false", explanation: "After car and pet an s is left over, and after carp no word fits." },
        ],
        constraints: [
            "The text has 1 to 300 characters.",
            "There are 1 to 1,000 different words of 1 to 20 characters each.",
            "The text and the words use only the small letters a to z.",
        ],
    },
    {
        id: "longest-increasing-subsequence",
        title: "Longest Increasing Subsequence",
        difficulty: "Medium",
        description: "Take away any numbers from a list, maybe none, and keep the others in their order. Each number that is left must be larger than the one before it. Return how many numbers can be left at most.",
        examples: [
            { input: "nums = [4, 1, 6, 2, 3, 8]", output: "4", explanation: "Without 4 and 6, the numbers 1, 2, 3, 8 are left." },
            { input: "nums = [9, 7, 7, 2]", output: "1", explanation: "No number is larger than one before it. Two equal numbers do not count as increasing." },
        ],
        constraints: [
            "The list has 1 to 2,500 numbers.",
            "Each number is from -10,000 to 10,000.",
        ],
    },
    {
        id: "partition-equal-subset-sum",
        title: "Partition Equal Subset Sum",
        difficulty: "Medium",
        description: "You get a list of whole numbers. Decide whether they can be split into two groups with the same sum. Every number goes into exactly one of the groups.",
        examples: [
            { input: "nums = [3, 5, 2, 6]", output: "true", explanation: "3 + 5 and 2 + 6 are both 8." },
            { input: "nums = [1, 2, 9]", output: "false", explanation: "The group with the 9 always has the larger sum." },
        ],
        constraints: [
            "The list has 1 to 200 numbers, each from 1 to 100.",
            "The sum of a group without numbers is 0.",
        ],
    },
    {
        id: "unique-paths",
        title: "Unique Paths",
        difficulty: "Medium",
        description: "A robot stands in the top left cell of a grid and wants to reach the bottom right cell. With each move it goes one cell to the right or one cell down. Return the number of different paths it can take.",
        examples: [
            { input: "rows = 3, columns = 4", output: "10", explanation: "One of the 10 paths goes right, right, right, down, down. Another one goes down first and then right, right, down, right." },
            { input: "rows = 2, columns = 5", output: "5", explanation: "The only move down can be in any of the 5 columns." },
        ],
        constraints: [
            "The grid has 1 to 100 rows and 1 to 100 columns.",
            "There are at most 50,000,000 different paths.",
            "A grid with only one cell has 1 path, which has no moves.",
        ],
    },
    {
        id: "longest-common-subsequence",
        title: "Longest Common Subsequence",
        difficulty: "Medium",
        description: "You get two texts. Cross out any characters in each of them, maybe none, so that the same text is left in both. The characters that are left keep their order. Return the largest length that can be left, or 0 if the texts have nothing in common.",
        examples: [
            { input: 'first = "planet", second = "lantern"', output: "4", explanation: "The letters l, a, n, t are in both texts in this order. There is no way to keep 5." },
            { input: 'first = "dog", second = "sky"', output: "0", explanation: "No letter is in both texts." },
        ],
        constraints: [
            "Each text has 1 to 1,000 characters.",
            "The texts use only the small letters a to z.",
        ],
    },
    {
        id: "best-time-to-buy-and-sell-stock-with-cooldown",
        title: "Best Time to Buy and Sell Stock with Cooldown",
        difficulty: "Medium",
        description: "You get the price of a share for each day, in order. On each day you can buy one share, sell the share you have, or do nothing. You can never have more than one share. On the day after you sell, you cannot buy. Buy and sell as often as you like and return the largest total profit.",
        examples: [
            { input: "prices = [1, 4, 6, 2, 7]", output: "8", explanation: "Buy at 1 and sell at 4. You cannot buy on the next day. Then buy at 2 and sell at 7. That makes 3 + 5 = 8." },
            { input: "prices = [9, 6, 3]", output: "0", explanation: "The price only falls, so it is best to buy nothing." },
        ],
        constraints: [
            "There are 1 to 5,000 days.",
            "Each price is a whole number from 0 to 1,000.",
        ],
    },
    {
        id: "coin-change-ii",
        title: "Coin Change II",
        difficulty: "Medium",
        description: "You get the values of some coins and an amount. There are as many coins of each value as you like. Return how many different sets of coins add up to exactly the amount. The order of the coins does not matter, so 2 + 3 and 3 + 2 are the same.",
        examples: [
            { input: "coins = [2, 3, 5], amount = 8", output: "3", explanation: "The sets are 5 + 3, 3 + 3 + 2 and 2 + 2 + 2 + 2." },
            { input: "coins = [4, 6], amount = 9", output: "0", explanation: "These coins only make even amounts." },
        ],
        constraints: [
            "There are 1 to 100 different coin values, each from 1 to 5,000.",
            "The amount is from 0 to 5,000. For an amount of 0 the answer is 1, because taking no coins is one way.",
            "The answer is at most 2,000,000,000, also for every smaller amount and with fewer of the coins.",
        ],
    },
    {
        id: "target-sum",
        title: "Target Sum",
        difficulty: "Medium",
        description: "You get a list of whole numbers and a target. Put a plus or a minus in front of every number and add them all up. Return in how many ways the result is the target. Two ways are different when some position has another sign, even if the number there is 0.",
        examples: [
            { input: "nums = [2, 1, 1, 3], target = 1", output: "3", explanation: "The ways are +2 +1 +1 -3, -2 -1 +1 +3 and -2 +1 -1 +3." },
            { input: "nums = [5, 3], target = 1", output: "0", explanation: "The possible results are 8, 2, -2 and -8." },
        ],
        constraints: [
            "The list has 1 to 20 numbers, each from 0 to 1,000.",
            "All numbers together add up to at most 1,000.",
            "The target is from -1,000 to 1,000.",
        ],
    },
    {
        id: "interleaving-string",
        title: "Interleaving String",
        difficulty: "Medium",
        description: "You get two texts and a mix. Decide whether the mix can be made from the two texts. It must use every character of both texts exactly once and nothing else, and the characters of each text must stay in their order. Characters of the other text may stand between them.",
        examples: [
            { input: 'first = "cat", second = "dog", mix = "cdoatg"', output: "true", explanation: "The characters c, a, t are at positions 0, 3, 4 and d, o, g are at positions 1, 2, 5." },
            { input: 'first = "ab", second = "cd", mix = "dacb"', output: "false", explanation: "In the mix the d stands before the c, but in the second text it comes after it." },
        ],
        constraints: [
            "The first and the second text have 0 to 100 characters each. The mix has 0 to 200.",
            "All three use only the small letters a to z.",
            "Two empty texts make an empty mix.",
        ],
    },
    {
        id: "longest-increasing-path-in-a-matrix",
        title: "Longest Increasing Path in a Matrix",
        difficulty: "Hard",
        description: "You get a grid of whole numbers. A path starts at any cell and moves up, down, left or right, each time to a cell with a larger number. It cannot leave the grid or move to a corner neighbour. Return the number of cells in the longest path.",
        examples: [
            { input: "grid = [[1, 2, 9], [8, 3, 4], [7, 6, 5]]", output: "8", explanation: "The path goes from 1 to 2, 3 and so on up to 8. The 9 does not touch the 8." },
            { input: "grid = [[5, 5], [5, 5]]", output: "1", explanation: "No cell has a neighbour with a larger number, so a path has only one cell." },
        ],
        constraints: [
            "The grid has 1 to 200 rows and 1 to 200 columns.",
            "Each number is from -1,000,000,000 to 1,000,000,000.",
        ],
    },
    {
        id: "distinct-subsequences",
        title: "Distinct Subsequences",
        difficulty: "Hard",
        description: "You get a text and a target. Cross out some characters of the text, maybe none, so that exactly the target is left. The characters that are left keep their order. Return in how many ways this can be done. Two ways are different when they keep characters at different positions.",
        examples: [
            { input: 'text = "balloon", target = "lon"', output: "4", explanation: "Keep one of the two l, one of the two o, and the n. That makes 2 x 2 = 4 ways." },
            { input: 'text = "cat", target = "act"', output: "0", explanation: "The text has no a before its c." },
        ],
        constraints: [
            "The text and the target have 1 to 1,000 characters each.",
            "Both use only the small letters a to z.",
            "The answer is at most 2,000,000,000, also when only a part of the text or a part of the target is used.",
        ],
    },
    {
        id: "edit-distance",
        title: "Edit Distance",
        difficulty: "Medium",
        description: "You want to turn the first text into the second one. One change adds a character at any place, removes a character, or replaces a character by another one. Return the smallest number of changes that is enough.",
        examples: [
            { input: 'first = "flask", second = "last"', output: "2", explanation: "Remove the f and replace the k by a t." },
            { input: 'first = "", second = "hey"', output: "3", explanation: "All three letters have to be added." },
        ],
        constraints: [
            "Each text has 0 to 500 characters.",
            "The texts use only the small letters a to z.",
        ],
    },
    {
        id: "burst-balloons",
        title: "Burst Balloons",
        difficulty: "Hard",
        description: "A row of balloons has a number on each one. When you burst a balloon, you get its number times the number of the balloon at its left times the number of the balloon at its right. Where there is no balloon on a side, use 1. Then the balloon is gone, and the ones beside it become neighbours. Burst all of them and return the most points you can get in total.",
        examples: [
            { input: "balloons = [2, 4, 3]", output: "33", explanation: "Burst the 4 for 2 x 4 x 3 = 24, then the 2 for 1 x 2 x 3 = 6, then the 3 for 3." },
            { input: "balloons = [3, 6]", output: "24", explanation: "Burst the 3 for 1 x 3 x 6 = 18, then the 6 for 6." },
        ],
        constraints: [
            "There are 1 to 300 balloons.",
            "Each number is from 0 to 100.",
        ],
    },
    {
        id: "regular-expression-matching",
        title: "Regular Expression Matching",
        difficulty: "Hard",
        description: "Decide whether a pattern fits a text. A letter in the pattern stands for itself, and a dot stands for any one character. A star says that the letter or dot just before it can be there any number of times, also zero times. With a dot and a star, the characters do not have to be equal. The pattern has to fit the whole text, not only a part of it.",
        examples: [
            { input: 'text = "haaay", pattern = "ha*y"', output: "true", explanation: "The a with the star stands for the three a in the middle." },
            { input: 'text = "hay", pattern = "h."', output: "false", explanation: "The pattern fits the first two characters, but the y is left over." },
        ],
        constraints: [
            "The text has 0 to 100 characters, only small letters from a to z.",
            "The pattern has 1 to 100 characters, only small letters from a to z, dots and stars.",
            "There is always a letter or a dot just before a star.",
        ],
    },
];
