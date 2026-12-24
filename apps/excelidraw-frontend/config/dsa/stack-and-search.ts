import type { DsaProblem } from "./types";

export const STACK_AND_SEARCH: DsaProblem[] = [
    {
        id: "min-stack",
        title: "Min Stack",
        difficulty: "Medium",
        description: "Write a class MinStack for a pile of numbers that also knows its smallest one. push puts a number on top. pop takes the top number away and returns nothing. top returns the number on top, and getMin returns the smallest number in the pile. Neither of these two changes the pile. In the examples, the operations are called one after the other, each with its values, and the output has null for a call that returns nothing.",
        examples: [
            { input: 'operations = ["MinStack", "push", "push", "getMin", "pop", "getMin", "top"], values = [[], [8], [5], [], [], [], []]', output: "[null, null, null, 5, null, 8, 8]", explanation: "The smallest number is 5 until pop takes it away. Then only 8 is left." },
            { input: 'operations = ["MinStack", "push", "push", "top", "getMin"], values = [[], [-1], [6], [], []]', output: "[null, null, null, 6, -1]", explanation: "6 is on top, but -1 below it is smaller." },
        ],
        constraints: [
            "Numbers are from -1,000,000,000 to 1,000,000,000 and can repeat.",
            "pop, top and getMin are only called when the pile holds at least one number.",
            "There are up to 10,000 calls.",
        ],
    },
    {
        id: "evaluate-reverse-polish-notation",
        title: "Evaluate Reverse Polish Notation",
        difficulty: "Medium",
        description: "In this way of writing a calculation, the sign comes after its two values: 8 - 3 is written as 8 3 -. A value is a number or the result of an earlier part, so no brackets are needed. You get the numbers and signs as a list of texts. Return the result.",
        examples: [
            { input: 'tokens = ["7", "2", "-", "3", "*"]', output: "15", explanation: "This is (7 - 2) * 3." },
            { input: 'tokens = ["6", "-4", "/"]', output: "-1", explanation: "6 divided by -4 is -1.5. Without the part after the point, that is -1." },
        ],
        constraints: [
            "The list has 1 to 10,000 texts. Each is a whole number from -200 to 200 or one of the signs +, -, * and /.",
            "A division drops everything after the decimal point, also for negative results.",
            "The calculation is always complete and never divides by 0.",
            "Every result on the way fits in a signed 32-bit number.",
        ],
    },
    {
        id: "generate-parentheses",
        title: "Generate Parentheses",
        difficulty: "Medium",
        description: "Return every text that can be made from exactly the given number of pairs of round brackets, so that each opening bracket is closed later and no bracket is closed before it is opened. Return them in any order, each one once.",
        examples: [
            { input: "pairs = 2", output: '["(())", "()()"]', explanation: "The second pair stands either inside the first one or behind it." },
            { input: "pairs = 1", output: '["()"]', explanation: "One pair can be written in only one way." },
        ],
        constraints: [
            "There are 1 to 8 pairs.",
        ],
    },
    {
        id: "daily-temperatures",
        title: "Daily Temperatures",
        difficulty: "Medium",
        description: "You get the temperature of each day, in order. For each day, return how many days pass until the first later day that is warmer. Use 0 for a day after which it never gets warmer.",
        examples: [
            { input: "temperatures = [61, 58, 64, 64, 70]", output: "[2, 1, 2, 1, 0]", explanation: "The third day has 64. The next day is just as warm, so its first warmer day comes 2 days later." },
            { input: "temperatures = [80, 72, 72, 75]", output: "[0, 2, 1, 0]", explanation: "No later day is warmer than 80, and nothing comes after the last day." },
        ],
        constraints: [
            "There are 1 to 100,000 days.",
            "Temperatures are whole numbers from -200 to 200.",
            "A day with the same temperature is not warmer.",
        ],
    },
    {
        id: "car-fleet",
        title: "Car Fleet",
        difficulty: "Medium",
        description: "Cars drive along a road with one lane to the same target. You get the target, where each car starts, and its speed in miles per hour. No car can overtake. One that catches up with a slower car drives right behind it at the slower speed from then on. Cars that drive together are a fleet, and a car alone is a fleet too. Return how many fleets arrive at the target.",
        examples: [
            { input: "target = 20, positions = [14, 5, 10, 0], speeds = [1, 5, 2, 2]", output: "2", explanation: "The cars from 5 and 10 both catch up with the slow car from 14. The car from 0 arrives alone, 4 hours after them." },
            { input: "target = 12, positions = [2, 6], speeds = [5, 3]", output: "1", explanation: "Both cars need 2 hours, so they meet at the target. That makes them one fleet." },
        ],
        constraints: [
            "There are 1 to 10,000 cars. The two lists have the same length, and the same place in both belongs to the same car.",
            "The target is from 1 to 10,000. Every car starts at 0 or later and before the target.",
            "No two cars start at the same position.",
            "Speeds are whole numbers from 1 to 10,000.",
            "A car that catches up exactly at the target is part of that fleet.",
        ],
    },
    {
        id: "largest-rectangle-in-histogram",
        title: "Largest Rectangle in Histogram",
        difficulty: "Hard",
        description: "Bars stand side by side on one line. Each number is the height of one bar, and each bar is 1 wide. Find the largest rectangle that lies completely inside the bars, and return its area. It can go over several neighbouring bars.",
        examples: [
            { input: "heights = [3, 1, 4, 5, 4, 2]", output: "12", explanation: "The bars 4, 5 and 4 hold a rectangle that is 3 wide and 4 high." },
            { input: "heights = [2, 0, 3]", output: "3", explanation: "The bar of height 0 divides the others, so the last bar alone is the best." },
        ],
        constraints: [
            "There are 1 to 10,000 bars.",
            "Heights are whole numbers from 0 to 10,000.",
        ],
    },
    {
        id: "binary-search",
        title: "Binary Search",
        difficulty: "Easy",
        description: "You get a list of numbers, sorted from low to high, and a target. Return the position of the target in the list, counting from 0, or -1 if it is not there.",
        examples: [
            { input: "nums = [-8, -3, 2, 9, 14, 21], target = 14", output: "4", explanation: "14 is the fifth number, so its position is 4." },
            { input: "nums = [5, 12, 30], target = 10", output: "-1", explanation: "10 is not in the list." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers, and no number appears twice.",
            "The numbers and the target are from -1,000,000 to 1,000,000.",
        ],
    },
    {
        id: "search-matrix",
        title: "Search a 2D Matrix",
        difficulty: "Medium",
        description: "The numbers in each row of a table rise from left to right, and the first number of a row is larger than the last number of the row above. Decide whether a target is in the table.",
        examples: [
            { input: "matrix = [[2, 5, 8], [11, 14, 17], [20, 23, 26]], target = 14", output: "true", explanation: "14 is in the middle of the second row." },
            { input: "matrix = [[1, 6], [9, 15]], target = 8", output: "false", explanation: "The first row ends with 6 and the next one starts with 9, so 8 is missing." },
        ],
        constraints: [
            "The table has 1 to 100 rows and 1 to 100 columns.",
            "The numbers and the target are from -1,000,000 to 1,000,000.",
        ],
    },
    {
        id: "koko-eating-bananas",
        title: "Koko Eating Bananas",
        difficulty: "Medium",
        description: "Koko has several piles of bananas and a number of hours to eat them all. She chooses one speed, a whole number of bananas per hour. Each hour she picks one pile and eats that many bananas from it. If the pile has fewer, she finishes it and eats nothing more in that hour. Return the lowest speed at which she eats every banana in time.",
        examples: [
            { input: "piles = [5, 9, 4], hours = 5", output: "5", explanation: "At speed 5 she needs 1 + 2 + 1 = 4 hours. At speed 4 it would be 2 + 3 + 1 = 6 hours." },
            { input: "piles = [12, 7], hours = 2", output: "12", explanation: "She has only one hour for each pile, so the speed must be as large as the largest pile." },
        ],
        constraints: [
            "There are 1 to 1,000 piles, each with 1 to 1,000,000 bananas.",
            "The hours are at least the number of piles and at most 1,000,000,000.",
        ],
    },
    {
        id: "find-minimum-in-rotated-sorted-array",
        title: "Find Minimum in Rotated Sorted Array",
        difficulty: "Medium",
        description: "A list of different numbers was sorted from low to high. Then some numbers from its start, maybe none, were moved to its end without changing their order. Return the smallest number in the list.",
        examples: [
            { input: "nums = [17, 20, 3, 8, 11]", output: "3", explanation: "The sorted list was 3, 8, 11, 17, 20. The first three numbers were moved to the end." },
            { input: "nums = [4, 6, 9]", output: "4", explanation: "Nothing was moved here, so the smallest number is still the first." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers, and no number appears twice.",
            "The numbers are from -1,000,000 to 1,000,000.",
        ],
    },
    {
        id: "time-based-key-value-store",
        title: "Time Based Key Value Store",
        difficulty: "Medium",
        description: "Write a class TimeMap that remembers how the value of a key changes over time. set saves a value for a key at a time and returns nothing. get returns the value that the key had at the asked time: the one saved with the latest time that is not after it. If there is none, get returns an empty text. In the examples, the operations are called one after the other, each with its values, and the output has null for a call that returns nothing.",
        examples: [
            { input: 'operations = ["TimeMap", "set", "set", "get", "get"], values = [[], ["lamp", "on", 3], ["lamp", "off", 6], ["lamp", 5], ["lamp", 6]]', output: '[null, null, null, "on", "off"]', explanation: "At time 5 the lamp still has the value from time 3. At time 6 the new value counts." },
            { input: 'operations = ["TimeMap", "set", "get", "get"], values = [[], ["door", "open", 4], ["door", 2], ["gate", 9]]', output: '[null, null, "", ""]', explanation: "The door had no value before time 4, and the gate never got one." },
        ],
        constraints: [
            "Keys and values have 1 to 100 small letters and digits.",
            "Times are whole numbers from 1 to 10,000,000.",
            "Each call of set has a later time than all calls of set before it, also for other keys.",
            "There are up to 10,000 calls.",
        ],
    },
    {
        id: "median-of-two-sorted-arrays",
        title: "Median of Two Sorted Arrays",
        difficulty: "Hard",
        description: "You get two lists of numbers, each sorted from low to high. Think of all their numbers together in one sorted list. Return its median: the number in the middle, or the average of the two in the middle when the count is even.",
        examples: [
            { input: "first = [2, 8], second = [3, 10]", output: "5.5", explanation: "Together they are 2, 3, 8, 10. The average of 3 and 8 is 5.5." },
            { input: "first = [1, 4, 9], second = [4, 7]", output: "4", explanation: "Together they are 1, 4, 4, 7, 9, with the second 4 in the middle." },
        ],
        constraints: [
            "Each list has 0 to 1,000 numbers. At least one of them is not empty.",
            "The numbers are from -1,000,000 to 1,000,000 and can repeat.",
        ],
    },
    {
        id: "single-number",
        title: "Single Number",
        difficulty: "Easy",
        description: "In a list of numbers, one number appears once and every other number appears exactly twice. Return the one that appears once.",
        examples: [
            { input: "nums = [6, 2, 6, 9, 2]", output: "9", explanation: "6 and 2 are both there twice." },
            { input: "nums = [5, -3, 5]", output: "-3", explanation: "Only -3 has no second copy." },
        ],
        constraints: [
            "The list has 1 to 30,001 numbers.",
            "The numbers are from -1,000,000,000 to 1,000,000,000, in any order.",
        ],
    },
    {
        id: "number-of-one-bits",
        title: "Number of 1 Bits",
        difficulty: "Easy",
        description: "Write a number in binary, with the digits 0 and 1. Return how many digits are 1.",
        examples: [
            { input: "n = 13", output: "3", explanation: "13 is 1101 in binary." },
            { input: "n = 64", output: "1", explanation: "64 is 1000000 in binary." },
        ],
        constraints: [
            "The number is from 0 to 2,147,483,647.",
        ],
    },
    {
        id: "counting-bits",
        title: "Counting Bits",
        difficulty: "Easy",
        description: "For every number from 0 up to and including n, count the digits that are 1 when the number is written in binary. Return the counts as a list, starting with the one for 0.",
        examples: [
            { input: "n = 6", output: "[0, 1, 1, 2, 1, 2, 2]", explanation: "In binary, the numbers are 0, 1, 10, 11, 100, 101 and 110." },
            { input: "n = 1", output: "[0, 1]", explanation: "0 has no digit 1, and 1 has one." },
        ],
        constraints: [
            "n is from 0 to 1,000.",
            "The list has n + 1 counts.",
        ],
    },
    {
        id: "reverse-bits",
        title: "Reverse Bits",
        difficulty: "Easy",
        description: "Write a number with exactly 32 binary digits, with zeros in front where needed. Turn the order of the digits around, so that the last becomes the first. Return the number that they show now.",
        examples: [
            { input: "n = 12", output: "805306368", explanation: "12 is 28 zeros and then 1100. Turned around, that is 0011 and then 28 zeros, which is 805306368." },
            { input: "n = 1073741824", output: "2", explanation: "Only the second digit is 1. Turned around, it is the last but one." },
        ],
        constraints: [
            "The number is from 0 to 2,147,483,646.",
            "It is always even, so the result also fits in a signed 32-bit number.",
        ],
    },
    {
        id: "missing-number",
        title: "Missing Number",
        difficulty: "Easy",
        description: "A list holds n different numbers from 0 to n, where n is the length of the list. So exactly one number of that range is missing. Return it.",
        examples: [
            { input: "nums = [4, 2, 0, 1]", output: "3", explanation: "The list has 4 numbers, so the range is 0 to 4. Only 3 is not there." },
            { input: "nums = [1, 0]", output: "2", explanation: "The range is 0 to 2, and its last number is missing." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers, in any order.",
        ],
    },
    {
        id: "sum-of-two-integers",
        title: "Sum of Two Integers",
        difficulty: "Medium",
        description: "Return the sum of two whole numbers without using the operators + and -.",
        examples: [
            { input: "first = 7, second = 5", output: "12", explanation: "7 and 5 are 12 together." },
            { input: "first = -9, second = 3", output: "-6", explanation: "Starting at -9 and going up by 3 gives -6." },
        ],
        constraints: [
            "Both numbers are from -1,000,000,000 to 1,000,000,000.",
            "A minus sign in front of a number is fine, but do not add or subtract.",
        ],
    },
    {
        id: "reverse-integer",
        title: "Reverse Integer",
        difficulty: "Medium",
        description: "Turn the digits of a whole number around and return the new number. A negative number stays negative. Return 0 when the new number is smaller than -2,147,483,648 or larger than 2,147,483,647, so that it does not fit in a signed 32-bit number.",
        examples: [
            { input: "x = 4170", output: "714", explanation: "The digits turned around are 0714, and a number is written without the zero in front." },
            { input: "x = -58", output: "-85", explanation: "The minus sign stays in front." },
        ],
        constraints: [
            "The number is from -2,147,483,648 to 2,147,483,647.",
        ],
    },
];
