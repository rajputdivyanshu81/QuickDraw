import type { DsaProblem } from "./types";

export const GREEDY_AND_INTERVALS: DsaProblem[] = [
    {
        id: "maximum-subarray",
        title: "Maximum Subarray",
        difficulty: "Medium",
        description: "You get a list of whole numbers. Choose a run of one or more neighbouring numbers so that their sum is as large as possible. Return that sum.",
        examples: [
            { input: "nums = [3, -5, 6, -1, 4, -8, 2]", output: "9", explanation: "The run 6, -1, 4 adds up to 9. No other run adds up to more." },
            { input: "nums = [-7, -2, -4]", output: "-2", explanation: "The run needs at least one number, and -2 by itself is the best." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers.",
            "Each number is from -10,000 to 10,000.",
        ],
    },
    {
        id: "jump-game",
        title: "Jump Game",
        difficulty: "Medium",
        description: "You stand on the first position of a list. The number at a position is the largest number of steps you can jump to the right from there. You may also jump fewer steps. Decide whether you can get to the last position.",
        examples: [
            { input: "nums = [2, 0, 3, 0, 0, 1]", output: "true", explanation: "Jump 2 steps to the 3, and from there 3 steps to the last position." },
            { input: "nums = [1, 2, 1, 0, 6]", output: "false", explanation: "Every way ends at the 0, and from there you cannot move." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers, each from 0 to 100,000.",
            "With only one position you are already at the end, so the answer is true.",
        ],
    },
    {
        id: "jump-game-two",
        title: "Jump Game II",
        difficulty: "Medium",
        description: "You stand on the first position of a list. The number at a position is the largest number of steps you can jump to the right from there. You may also jump fewer steps. Return the smallest number of jumps that takes you to the last position.",
        examples: [
            { input: "nums = [1, 2, 1, 1, 3]", output: "3", explanation: "Jump from position 0 to 1, then to 3, then to 4. Two jumps are not enough." },
            { input: "nums = [2, 4, 1, 1, 1, 1]", output: "2", explanation: "Jump only 1 step to the 4, and from there 4 steps to the end. Jumping 2 steps at first takes longer." },
        ],
        constraints: [
            "The list has 1 to 10,000 numbers, each from 0 to 100,000.",
            "The last position can always be reached.",
            "With only one position you are already at the end, so the answer is 0.",
        ],
    },
    {
        id: "gas-station",
        title: "Gas Station",
        difficulty: "Medium",
        description: "Gas stations stand along a round road. At station i you can fill gas[i] litres into your car, and driving from station i to the next one uses cost[i] litres. After the last station comes the first one again. You start at one of the stations with an empty tank, which has room for any amount. Return the position of the station, counting from 0, from which you can drive once around the whole road, or -1 if there is none.",
        examples: [
            { input: "gas = [2, 3, 1, 6], cost = [3, 2, 4, 1]", output: "3", explanation: "Starting at station 3, there are 5 litres left on arrival at station 0, then 4 at station 1, 5 at station 2 and 2 back at station 3." },
            { input: "gas = [2, 5, 1], cost = [4, 3, 3]", output: "-1", explanation: "The whole way needs 10 litres, and all stations together have only 8." },
        ],
        constraints: [
            "There are 1 to 10,000 stations, and both lists have the same length.",
            "All numbers are from 0 to 10,000.",
            "There is never more than one station that works as the start.",
            "The tank may be exactly empty when you arrive at a station.",
        ],
    },
    {
        id: "hand-of-straights",
        title: "Hand of Straights",
        difficulty: "Medium",
        description: "You hold some cards, each with a number. Decide whether you can put all of them into groups of exactly the given size, so that the numbers in each group follow each other without a gap, such as 4, 5, 6. Every card must be in exactly one group.",
        examples: [
            { input: "hand = [4, 2, 5, 3, 3, 4], size = 3", output: "true", explanation: "The groups are 2, 3, 4 and 3, 4, 5." },
            { input: "hand = [1, 2, 4, 5, 6, 7], size = 3", output: "false", explanation: "The card 1 needs a 2 and a 3 in its group, and there is no 3." },
        ],
        constraints: [
            "There are 1 to 10,000 cards with numbers from 0 to 1,000,000,000.",
            "The size is from 1 to the number of cards.",
            "The same number can be on more than one card.",
        ],
    },
    {
        id: "merge-triplets",
        title: "Merge Triplets to Form Target Triplet",
        difficulty: "Medium",
        description: "You get a list of triplets, which are lists of three numbers, and a target triplet. In one step you choose two triplets [a, b, c] and [d, e, f] of the list and replace one of them with [max(a, d), max(b, e), max(c, f)]. You may take as many steps as you like, also none. Decide whether the target can become one of the triplets in the list.",
        examples: [
            { input: "triplets = [[1, 6, 3], [4, 2, 3], [2, 1, 5]], target = [4, 6, 5]", output: "true", explanation: "The first two triplets make [4, 6, 3]. Together with the third one that makes [4, 6, 5]." },
            { input: "triplets = [[3, 1, 2], [1, 4, 6]], target = [3, 4, 2]", output: "false", explanation: "Only the second triplet has the 4, but it also brings a 6 to the last place, where 2 is wanted." },
        ],
        constraints: [
            "There are 1 to 10,000 triplets.",
            "All numbers are from 1 to 1,000.",
            "If the target is in the list from the start, the answer is true.",
        ],
    },
    {
        id: "partition-labels",
        title: "Partition Labels",
        difficulty: "Medium",
        description: "Cut a text into as many parts as possible, so that no letter appears in more than one part. The parts stay in their order, and joined together they give the text again. Return the length of each part, from the first to the last.",
        examples: [
            { input: 's = "eabacbddf"', output: "[1, 5, 2, 1]", explanation: 'The parts are "e", "abacb", "dd" and "f". The second one cannot be cut, because it would split the a or the b.' },
            { input: 's = "xyzx"', output: "[4]", explanation: "The x is at both ends, so everything has to stay together." },
        ],
        constraints: [
            "The text has 1 to 10,000 characters.",
            "It holds only the small letters a to z.",
        ],
    },
    {
        id: "valid-parenthesis-string",
        title: "Valid Parenthesis String",
        difficulty: "Medium",
        description: "A text holds only the characters ( ) and *. Each * can stand for one opening bracket, for one closing bracket, or for nothing, and every * can be used in its own way. Decide whether the text can become balanced: every opening bracket has its own closing bracket later in the text, and every closing bracket has its own opening bracket before it.",
        examples: [
            { input: 's = "(*))"', output: "true", explanation: "With the * as an opening bracket the text is (()), which is balanced." },
            { input: 's = "*)("', output: "false", explanation: "Nothing comes after the last opening bracket, so it is never closed." },
        ],
        constraints: [
            "The text has 1 to 1,000 characters.",
            "A text in which nothing is left counts as balanced.",
        ],
    },
    {
        id: "insert-interval",
        title: "Insert Interval",
        difficulty: "Medium",
        description: "An interval [a, b] goes from a to b, with both ends included. You get a list of intervals, sorted by their start, and one more interval to add. Put it into the list and join all intervals that overlap into one. Intervals that touch, because one ends at the number where the other starts, count as overlapping and are joined too. Return the new list, sorted by start.",
        examples: [
            { input: "intervals = [[1, 3], [6, 8], [10, 12]], added = [7, 10]", output: "[[1, 3], [6, 12]]", explanation: "[7, 10] overlaps [6, 8] and touches [10, 12], so the three become [6, 12]." },
            { input: "intervals = [[2, 4], [9, 11]], added = [5, 7]", output: "[[2, 4], [5, 7], [9, 11]]", explanation: "[2, 4] and [5, 7] share no number, so they stay apart." },
        ],
        constraints: [
            "The list has 0 to 10,000 intervals.",
            "The intervals in the list do not overlap or touch each other.",
            "All numbers are from -1,000,000 to 1,000,000, and no interval ends before it starts. Start and end can be equal.",
        ],
    },
    {
        id: "merge-intervals",
        title: "Merge Intervals",
        difficulty: "Medium",
        description: "An interval [a, b] goes from a to b, with both ends included. You get a list of intervals in any order. Join all intervals that overlap, until none of them do. Intervals that touch, because one ends at the number where the other starts, count as overlapping and are joined too. Return the intervals that are left, sorted by their start from low to high.",
        examples: [
            { input: "intervals = [[7, 9], [1, 4], [3, 6]]", output: "[[1, 6], [7, 9]]", explanation: "[1, 4] and [3, 6] overlap and become [1, 6]. [7, 9] shares no number with it." },
            { input: "intervals = [[2, 5], [5, 8]]", output: "[[2, 8]]", explanation: "The two touch at 5, so they are joined." },
        ],
        constraints: [
            "The list has 1 to 10,000 intervals.",
            "All numbers are from -1,000,000 to 1,000,000, and no interval ends before it starts. Start and end can be equal.",
            "The same interval can be in the list more than once.",
        ],
    },
    {
        id: "non-overlapping-intervals",
        title: "Non Overlapping Intervals",
        difficulty: "Medium",
        description: "You get a list of intervals [start, end] in any order. Remove as few of them as possible, so that no two of the remaining ones overlap. Intervals that only touch, because one ends at the number where the other starts, do not overlap. Return how many intervals you have to remove.",
        examples: [
            { input: "intervals = [[1, 3], [2, 5], [3, 6]]", output: "1", explanation: "Without [2, 5] the other two only touch at 3, which is allowed." },
            { input: "intervals = [[4, 7], [4, 7], [4, 7]]", output: "2", explanation: "Equal intervals overlap, so only one of the three can stay." },
        ],
        constraints: [
            "The list has 1 to 10,000 intervals.",
            "All numbers are from -1,000,000 to 1,000,000, and every interval starts before it ends.",
        ],
    },
    {
        id: "meeting-rooms",
        title: "Meeting Rooms",
        difficulty: "Easy",
        description: "You get the times of some meetings as [start, end], in any order. Decide whether one person can go to all of them, which means that no two meetings overlap. A meeting may start at the moment when another one ends: meetings that only touch do not overlap.",
        examples: [
            { input: "intervals = [[9, 10], [13, 15], [10, 12]]", output: "true", explanation: "The second meeting of the day starts at 10, just when the first one ends. The last one starts later." },
            { input: "intervals = [[9, 11], [14, 16], [10, 12]]", output: "false", explanation: "From 10 to 11 there are two meetings at the same time." },
        ],
        constraints: [
            "There are 0 to 10,000 meetings. With no meetings the answer is true.",
            "All times are from 0 to 1,000,000, and every meeting starts before it ends.",
        ],
    },
    {
        id: "meeting-rooms-two",
        title: "Meeting Rooms II",
        difficulty: "Medium",
        description: "You get the times of some meetings as [start, end], in any order. Each meeting needs a room for itself from its start to its end. A room is free again at the moment when its meeting ends, so meetings that only touch do not overlap and can use the same room. Return the smallest number of rooms that is enough for all meetings.",
        examples: [
            { input: "intervals = [[9, 12], [10, 11], [11, 14]]", output: "2", explanation: "The meeting from 9 to 12 needs one room. The other two follow each other in a second room." },
            { input: "intervals = [[1, 3], [3, 5], [5, 6]]", output: "1", explanation: "Each meeting starts when the one before it ends, so they can share a room." },
        ],
        constraints: [
            "There are 0 to 10,000 meetings. With no meetings the answer is 0.",
            "All times are from 0 to 1,000,000, and every meeting starts before it ends.",
        ],
    },
    {
        id: "minimum-interval-for-each-query",
        title: "Minimum Interval to Include Each Query",
        difficulty: "Hard",
        description: "You get a list of intervals [left, right] and a list of numbers called queries. An interval includes every number from left to right, and both ends belong to it. Its size is right - left + 1. For each query, find the smallest interval that includes it and take the size of that interval, or -1 if no interval includes it. Return these sizes in the order of the queries.",
        examples: [
            { input: "intervals = [[1, 8], [3, 5], [5, 10]], queries = [4, 5, 9, 12]", output: "[3, 3, 6, -1]", explanation: "[3, 5] has size 3 and includes 4 and 5. Only [5, 10], with size 6, includes 9. No interval includes 12." },
            { input: "intervals = [[2, 2], [1, 3]], queries = [2, 1, 2]", output: "[1, 3, 1]", explanation: "[2, 2] has size 1 and includes only the number 2. The number 1 is only in [1, 3]." },
        ],
        constraints: [
            "There are 1 to 10,000 intervals and 1 to 10,000 queries, both in any order.",
            "All numbers are from -1,000,000 to 1,000,000, and left is never larger than right.",
            "Intervals can overlap, and the same query can appear more than once.",
        ],
    },
];
