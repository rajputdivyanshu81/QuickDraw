import type { DsaProblem } from "./types";

export const LISTS_AND_MATH: DsaProblem[] = [
    {
        id: "merge-two-sorted-lists",
        title: "Merge Two Sorted Lists",
        difficulty: "Easy",
        description: "You get two linked lists, each sorted from low to high. Join their nodes into one sorted linked list and return its first node. The examples show each list as its values in order.",
        examples: [
            { input: "first = [1, 5, 8], second = [2, 5]", output: "[1, 2, 5, 5, 8]", explanation: "All five values are there in order. The 5 that is in both lists appears twice." },
            { input: "first = [], second = [3, 4]", output: "[3, 4]", explanation: "The first list is empty, so only the nodes of the second are left." },
        ],
        constraints: [
            "Each list has 0 to 1,000 nodes. Two empty lists give an empty list.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "reorder-list",
        title: "Reorder List",
        difficulty: "Medium",
        description: "You get the first node of a singly linked list. Change the order of its nodes to: the first, the last, the second, the second from the end, the third, the third from the end, and so on, until every node is used once. Change the list itself and return nothing. The examples show the list as its values in order, and the output is the list after the change.",
        examples: [
            { input: "head = [1, 8, 3, 5]", output: "[1, 5, 8, 3]", explanation: "The first node is 1 and the last is 5. Then come 8, the second, and 3, the second from the end." },
            { input: "head = [2, 9, 4, 7, 6]", output: "[2, 6, 9, 7, 4]", explanation: "The list has an odd number of nodes, so the one in the middle, 4, comes last." },
        ],
        constraints: [
            "The list has 1 to 5,000 nodes.",
            "Values are from -1,000 to 1,000 and can repeat.",
            "Change the arrows between the nodes. Do not change the values inside them.",
        ],
    },
    {
        id: "remove-nth-node-from-end-of-list",
        title: "Remove Nth Node From End of List",
        difficulty: "Medium",
        description: "You get the first node of a singly linked list and a number n. Remove the node that is at place n when you count from the end, where the last node is at place 1. Return the first node of the list that is left. The examples show each list as its values in order.",
        examples: [
            { input: "head = [6, 3, 8, 1], n = 2", output: "[6, 3, 1]", explanation: "Counted from the end, 1 is at place 1 and 8 is at place 2, so 8 goes." },
            { input: "head = [4, 9], n = 2", output: "[9]", explanation: "The second node from the end is the first node of the list." },
        ],
        constraints: [
            "The list has 1 to 5,000 nodes, and n is from 1 to the number of nodes.",
            "Values are from -1,000 to 1,000 and can repeat.",
            "If the only node is removed, the answer is an empty list.",
        ],
    },
    {
        id: "add-two-numbers",
        title: "Add Two Numbers",
        difficulty: "Medium",
        description: "Two whole numbers are stored as linked lists. Each node holds one digit, and the digits are in reverse order: the first node holds the ones, the second the tens, and so on. Add the two numbers and return the sum as a linked list of the same kind. The examples show each list as its values in order.",
        examples: [
            { input: "first = [5, 7, 1], second = [8, 4]", output: "[3, 2, 2]", explanation: "The lists stand for 175 and 48, and 175 + 48 = 223." },
            { input: "first = [9, 9], second = [1]", output: "[0, 0, 1]", explanation: "99 + 1 = 100, which has one digit more than 99." },
        ],
        constraints: [
            "Each list has 1 to 200 nodes, so a number can be too big for the number types of your language.",
            "Each value is a digit from 0 to 9.",
            "The last node of a list is not 0, except for the number 0, which is one node with a 0. This is also true for the answer.",
        ],
    },
    {
        id: "find-the-duplicate-number",
        title: "Find the Duplicate Number",
        difficulty: "Medium",
        description: "A list holds n + 1 whole numbers, and each of them is from 1 to n. Exactly one number is in the list more than once. It can be there twice or even more often. Return this number.",
        examples: [
            { input: "nums = [4, 3, 1, 4, 2]", output: "4", explanation: "The list has 5 numbers from 1 to 4, and only 4 appears again." },
            { input: "nums = [2, 5, 2, 3, 2, 1]", output: "2", explanation: "2 is there three times. The number 4 is missing, which is allowed." },
        ],
        constraints: [
            "n is from 1 to 100,000.",
            "Do not change the list, not even for a moment.",
            "Use only a small amount of extra memory that does not grow with the list, so do not copy it.",
            "Comparing every number with every other one is too slow.",
        ],
    },
    {
        id: "least-recently-used-cache",
        title: "LRU Cache",
        difficulty: "Medium",
        description: "Write a class LRUCache that stores values under keys and has room for a fixed number of keys. LRUCache(capacity) makes an empty cache with room for capacity keys. get(key) returns the value of the key, or -1 if the key is not in the cache. put(key, value) stores the value under the key and replaces the old value if the key is already there. If a new key does not fit, put first removes the key that has not been used for the longest time. A key is used when get finds it and when put stores it. The examples list the calls, what goes into each call and what each call gives back, with null for nothing.",
        examples: [
            {
                input: 'operations = ["LRUCache", "put", "put", "put", "put", "get", "get"], values = [[2], [5, 50], [8, 80], [5, 55], [9, 90], [8], [5]]',
                output: "[null, null, null, null, null, -1, 55]",
                explanation: "Storing 55 uses key 5 again. So key 8 has waited longest when key 9 needs room, and it is removed.",
            },
            {
                input: 'operations = ["LRUCache", "put", "get", "put", "get", "get"], values = [[1], [4, 7], [4], [6, 1], [4], [6]]',
                output: "[null, null, 7, null, -1, 1]",
                explanation: "There is room for only one key, so key 6 takes the place of key 4.",
            },
        ],
        constraints: [
            "The capacity is from 1 to 3,000.",
            "Keys and values are from 0 to 100,000.",
            "There are up to 100,000 calls. Going through all stored keys in a call is too slow.",
        ],
    },
    {
        id: "reverse-nodes-in-k-group",
        title: "Reverse Nodes in K Group",
        difficulty: "Hard",
        description: "You get the first node of a singly linked list and a number k. Split the list from its start into groups of k nodes and turn each group around. If fewer than k nodes are left at the end, they stay in their order. Return the new first node. The examples show each list as its values in order.",
        examples: [
            { input: "head = [4, 7, 1, 9, 3], k = 2", output: "[7, 4, 9, 1, 3]", explanation: "The groups 4, 7 and 1, 9 are turned around. The 3 is alone and stays where it is." },
            { input: "head = [6, 2, 8], k = 3", output: "[8, 2, 6]", explanation: "The whole list is one group." },
        ],
        constraints: [
            "The list has 1 to 5,000 nodes, and k is from 1 to the number of nodes.",
            "Values are from -1,000 to 1,000 and can repeat.",
            "Change the arrows between the nodes. Do not change the values inside them.",
        ],
    },
    {
        id: "rotate-image",
        title: "Rotate Image",
        difficulty: "Medium",
        description: "An image is a grid of numbers with as many rows as columns. Turn it clockwise by a quarter turn, so that the top row becomes the right column. Change the grid itself and return nothing. The output in the examples is the grid after the change.",
        examples: [
            { input: "image = [[5, 1], [7, 2]]", output: "[[7, 5], [2, 1]]", explanation: "The top row 5, 1 is now the right column, read from top to bottom." },
            { input: "image = [[2, 0, 6], [4, 8, 1], [3, 9, 5]]", output: "[[3, 4, 2], [9, 8, 0], [5, 1, 6]]", explanation: "The left column 2, 4, 3 is now the top row, read from right to left. The 8 in the middle stays." },
        ],
        constraints: [
            "The image has 1 to 100 rows and the same number of columns.",
            "Values are from -1,000 to 1,000.",
            "Do not make a second grid.",
        ],
    },
    {
        id: "spiral-matrix",
        title: "Spiral Matrix",
        difficulty: "Medium",
        description: "Return all values of a grid in the order of a spiral. Start at the top left and go right along the top row, down the right column, left along the bottom row and up the left column. Then go on in the same way with the values inside, until each value was visited once.",
        examples: [
            { input: "grid = [[4, 8], [1, 7], [3, 5]]", output: "[4, 8, 7, 5, 3, 1]", explanation: "The path goes right over 4 and 8, down over 7 and 5, left to 3 and up to 1." },
            { input: "grid = [[6, 2, 9]]", output: "[6, 2, 9]", explanation: "With a single row, the path only goes to the right." },
        ],
        constraints: [
            "The grid has 1 to 100 rows and 1 to 100 columns. All rows have the same length.",
            "Values are from -1,000 to 1,000 and can repeat.",
        ],
    },
    {
        id: "set-matrix-zeroes",
        title: "Set Matrix Zeroes",
        difficulty: "Medium",
        description: "You get a grid of whole numbers. For every 0 that is in the grid at the start, set all values in its row and in its column to 0. A 0 that you write yourself does not count. Change the grid itself and return nothing. The output in the examples is the grid after the change.",
        examples: [
            { input: "grid = [[5, 0, 2], [1, 3, 4]]", output: "[[0, 0, 0], [1, 0, 4]]", explanation: "The only 0 is in the first row and the second column, so both of them become 0." },
            { input: "grid = [[0, 7, 3], [8, 9, -1], [6, 4, 2]]", output: "[[0, 0, 0], [0, 9, -1], [0, 4, 2]]", explanation: "The 0 in the corner clears the top row and the left column." },
        ],
        constraints: [
            "The grid has 1 to 200 rows and 1 to 200 columns. All rows have the same length.",
            "Values are from -1,000,000,000 to 1,000,000,000.",
            "Do not make a copy of the grid.",
        ],
    },
    {
        id: "happy-number",
        title: "Happy Number",
        difficulty: "Easy",
        description: "Take a whole number and replace it by the sum of the squares of its digits. Do the same with the result, again and again. The number is happy if this reaches 1 at some point. Otherwise it goes on forever without reaching 1. Return true if n is happy and false if it is not.",
        examples: [
            { input: "n = 23", output: "true", explanation: "4 + 9 = 13, then 1 + 9 = 10, then 1 + 0 = 1." },
            { input: "n = 4", output: "false", explanation: "The numbers after 4 are 16, 37, 58, 89, 145, 42, 20 and then 4 again, so 1 never comes." },
        ],
        constraints: [
            "n is from 1 to 2,147,483,647.",
        ],
    },
    {
        id: "plus-one",
        title: "Plus One",
        difficulty: "Easy",
        description: "A whole number is given as the list of its digits, from left to right as you write it. Add 1 to the number and return the digits of the result in the same way.",
        examples: [
            { input: "digits = [3, 0, 9]", output: "[3, 1, 0]", explanation: "309 + 1 = 310." },
            { input: "digits = [9, 9]", output: "[1, 0, 0]", explanation: "99 + 1 = 100, so the result has one digit more." },
        ],
        constraints: [
            "The list has 1 to 200 digits, so the number can be too big for the number types of your language.",
            "Each value is from 0 to 9.",
            "The first digit is not 0, except for the number 0, which is [0].",
        ],
    },
    {
        id: "power",
        title: "Pow(x, n)",
        difficulty: "Medium",
        description: "You get a decimal number, the base, and a whole number, the exponent. Return the base raised to the power of the exponent. An exponent of 0 gives 1. A negative exponent gives 1 divided by the power with the positive exponent. Do the calculation yourself, without a power function or power operator of your language.",
        examples: [
            { input: "base = 1.5, exponent = 3", output: "3.375", explanation: "1.5 * 1.5 * 1.5 = 3.375." },
            { input: "base = 4.0, exponent = -2", output: "0.0625", explanation: "4 * 4 = 16, and 1 / 16 = 0.0625." },
        ],
        constraints: [
            "The base is from -100 to 100. If it is 0, the exponent is at least 1.",
            "The exponent is from -2,147,483,647 to 2,147,483,647. Multiplying that many times is too slow.",
            "The result is from -10,000 to 10,000. It may be off by up to 0.00001.",
        ],
    },
    {
        id: "multiply-strings",
        title: "Multiply Strings",
        difficulty: "Medium",
        description: "Two whole numbers are given as texts of digits. Multiply them and return the product as a text of digits.",
        examples: [
            { input: 'first = "27", second = "14"', output: '"378"', explanation: "27 * 14 = 378." },
            { input: 'first = "99", second = "99"', output: '"9801"', explanation: "99 * 99 = 9801, which has four digits." },
        ],
        constraints: [
            "Each text has 1 to 200 characters, all of them digits from 0 to 9.",
            "No number starts with a 0, except for the number 0 itself. This is also true for the answer.",
            "Do not turn a whole text into a number, and do not use a type or library for big numbers.",
        ],
    },
    {
        id: "detect-squares",
        title: "Detect Squares",
        difficulty: "Medium",
        description: "Write a class DetectSquares that collects points on a flat map. DetectSquares() starts without points. add(point) stores a point, given as [x, y]. The same point can be added again, and each copy counts as a point of its own. count(point) returns in how many ways three of the stored points form a square together with the given point. The square must have sides longer than 0 that run straight along the x and y directions. The point given to count is not stored, and it does not have to be a stored point. The examples list the calls, what goes into each call and what each call gives back, with null for nothing.",
        examples: [
            {
                input: 'operations = ["DetectSquares", "add", "add", "add", "count", "count"], values = [[], [[1, 1]], [[1, 4]], [[4, 1]], [[4, 4]], [[2, 2]]]',
                output: "[null, null, null, null, 1, 0]",
                explanation: "The point [4, 4] is the missing corner of a square with sides of length 3. The point [2, 2] is not a corner of any square.",
            },
            {
                input: 'operations = ["DetectSquares", "add", "add", "add", "add", "count"], values = [[], [[0, 0]], [[2, 0]], [[0, 2]], [[0, 2]], [[2, 2]]]',
                output: "[null, null, null, null, null, 2]",
                explanation: "The point [0, 2] is stored twice, so there are two ways to choose the three other corners.",
            },
        ],
        constraints: [
            "x and y are whole numbers from 0 to 1,000.",
            "There are up to 3,000 calls of add and count together.",
            "Every answer fits in a 32-bit whole number.",
        ],
    },
];
