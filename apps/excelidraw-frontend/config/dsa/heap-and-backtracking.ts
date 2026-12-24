import type { DsaProblem } from "./types";

export const HEAP_AND_BACKTRACKING: DsaProblem[] = [
    {
        id: "kth-largest-element-in-a-stream",
        title: "Kth Largest Element in a Stream",
        difficulty: "Easy",
        description: "Write a class KthLargest for a collection of numbers that keeps growing. The constructor gets k and a list with the first numbers. add(value) puts one more number into the collection and returns the k-th largest number that is in it now. Equal numbers count separately. In the examples, operations are the calls in order, starting with the constructor, and values are what goes into each call.",
        examples: [
            { input: 'operations = ["KthLargest", "add", "add", "add"], values = [[2, [7, 3, 9]], [5], [8], [12]]', output: "[null, 7, 8, 9]", explanation: "With 5 the two largest numbers are 9 and 7. Then they are 9 and 8, and at the end 12 and 9." },
            { input: 'operations = ["KthLargest", "add", "add", "add"], values = [[1, []], [-4], [-6], [0]]', output: "[null, -4, -4, 0]", explanation: "With k = 1, each call returns the largest number so far." },
        ],
        constraints: [
            "k is from 1 to 10,000.",
            "The first list has from k - 1 to 10,000 numbers, so there are always at least k numbers after a call of add.",
            "All numbers are from -10,000 to 10,000.",
            "add is called up to 10,000 times.",
        ],
    },
    {
        id: "last-stone-weight",
        title: "Last Stone Weight",
        difficulty: "Easy",
        description: "You get the weights of some stones. In each step, the two heaviest stones are knocked against each other. If they weigh the same, both are gone. If not, the lighter one is gone and the heavier one loses as much weight as the lighter one had. This goes on until at most one stone is left. Return its weight, or 0 if no stone is left.",
        examples: [
            { input: "stones = [5, 9, 4, 3]", output: "3", explanation: "9 and 5 leave a stone of 4. The two stones of 4 are then both gone, and the stone of 3 is left." },
            { input: "stones = [6, 6]", output: "0", explanation: "Both stones weigh the same, so nothing is left." },
        ],
        constraints: [
            "There are 1 to 1,000 stones.",
            "Each weight is a whole number from 1 to 1,000,000.",
        ],
    },
    {
        id: "k-closest-points-to-origin",
        title: "K Closest Points to Origin",
        difficulty: "Medium",
        description: "You get a list of points [x, y] on a flat map. Return the k points that are closest to the point [0, 0], measured in a straight line. Return them in any order.",
        examples: [
            { input: "points = [[3, 3], [-2, 4], [1, -5], [0, 4]], k = 2", output: "[[0, 4], [3, 3]]", explanation: "[0, 4] is 4 away and [3, 3] is about 4.24 away. The other two are farther away." },
            { input: "points = [[6, 1], [-1, -1]], k = 1", output: "[[-1, -1]]", explanation: "[-1, -1] is about 1.41 away, and [6, 1] is about 6.08 away." },
        ],
        constraints: [
            "The list has 1 to 10,000 points, and k is from 1 to the number of points.",
            "x and y are whole numbers from -10,000 to 10,000.",
            "The same point can be in the list more than once. Each copy counts as a point.",
            "Only one choice of k points is right: a point that is left out is always farther away than every point in the answer.",
        ],
    },
    {
        id: "kth-largest-element-in-an-array",
        title: "Kth Largest Element in an Array",
        difficulty: "Medium",
        description: "Return the k-th largest number of a list that is not sorted. Equal numbers count separately: in 5, 5, 2 the second largest number is 5.",
        examples: [
            { input: "nums = [4, 8, 1, 8, 6], k = 3", output: "6", explanation: "From high to low the list is 8, 8, 6, 4, 1. The third number is 6." },
            { input: "nums = [-3, -9], k = 2", output: "-9", explanation: "-3 is the largest number and -9 the second largest." },
        ],
        constraints: [
            "The list has 1 to 100,000 numbers, each from -10,000 to 10,000.",
            "k is from 1 to the number of items in the list.",
        ],
    },
    {
        id: "task-scheduler",
        title: "Task Scheduler",
        difficulty: "Medium",
        description: "A machine has to do a list of tasks. Each task is one capital letter, which says what kind of task it is. A task takes one time slot, and the machine does at most one task in a slot. Between two tasks of the same kind there must be at least pause other slots. In those slots the machine does other kinds of tasks or waits. You choose the order of the tasks. Return the smallest number of slots, with the waiting ones, until all tasks are done.",
        examples: [
            { input: 'tasks = ["B", "B", "C"], pause = 2', output: "4", explanation: "One best plan is B, C, wait, B. Two slots lie between the B tasks." },
            { input: 'tasks = ["A", "A", "D", "D", "E"], pause = 1', output: "5", explanation: "The plan A, D, A, D, E needs no waiting." },
        ],
        constraints: [
            "There are 1 to 10,000 tasks, each a letter from A to Z.",
            "The pause is from 0 to 100.",
        ],
    },
    {
        id: "design-twitter",
        title: "Design Twitter",
        difficulty: "Medium",
        description: "Write a class Twitter for a small message service. postTweet(user, tweet) saves that a user posts the message with the number tweet. getNewsFeed(user) returns the numbers of the 10 newest messages that were posted by this user or by anybody this user follows now, the newest first. It returns all of them when there are fewer than 10, and an empty list when there are none. follow(user, other) makes user follow other, and unfollow(user, other) ends that. In the examples, operations are the calls in order, starting with the constructor, and values are what goes into each call.",
        examples: [
            { input: 'operations = ["Twitter", "postTweet", "follow", "postTweet", "getNewsFeed", "unfollow", "getNewsFeed"], values = [[], [1, 50], [2, 1], [2, 31], [2], [2, 1], [2]]', output: "[null, null, null, null, [31, 50], null, [31]]", explanation: "User 2 first sees their own message 31 and message 50 of user 1. After unfollow only 31 is left." },
            { input: 'operations = ["Twitter", "postTweet", "postTweet", "getNewsFeed", "getNewsFeed"], values = [[], [4, 12], [4, 7], [4], [9]]', output: "[null, null, null, [7, 12], []]", explanation: "Message 7 is newer than 12. User 9 has no messages and follows nobody." },
        ],
        constraints: [
            "Users have numbers from 1 to 500. A user needs no sign-up before the first call.",
            "Messages have numbers from 0 to 10,000, and no number is posted twice. A larger number does not mean a newer message.",
            "Nobody follows or unfollows themselves.",
            "To follow somebody twice is the same as once. To unfollow somebody who is not followed changes nothing.",
            "There are up to 30,000 calls.",
        ],
    },
    {
        id: "find-median-from-data-stream",
        title: "Find Median From Data Stream",
        difficulty: "Hard",
        description: "Write a class MedianFinder for a collection of numbers that starts empty and keeps growing. addNum(num) puts one more number into it. findMedian() returns the median of all numbers so far: the number in the middle when they are sorted, or the average of the two in the middle when their count is even. In the examples, operations are the calls in order, starting with the constructor, and values are what goes into each call.",
        examples: [
            { input: 'operations = ["MedianFinder", "addNum", "addNum", "findMedian", "addNum", "findMedian"], values = [[], [8], [3], [], [4], []]', output: "[null, null, null, 5.5, null, 4]", explanation: "The average of 3 and 8 is 5.5. With 4 the sorted numbers are 3, 4, 8, and 4 is in the middle." },
            { input: 'operations = ["MedianFinder", "addNum", "findMedian", "addNum", "findMedian"], values = [[], [-6], [], [-6], []]', output: "[null, null, -6, null, -6]", explanation: "One number is its own median. Two equal numbers have that number as their average." },
        ],
        constraints: [
            "All numbers are whole numbers from -100,000 to 100,000.",
            "findMedian is only called when there is at least one number.",
            "There are up to 50,000 calls.",
        ],
    },
    {
        id: "subsets",
        title: "Subsets",
        difficulty: "Medium",
        description: "You get a list of different numbers. Return every group of numbers that can be picked from it, also the empty group and the group with all numbers. Return the groups in any order. The order of the numbers inside a group does not matter either.",
        examples: [
            { input: "nums = [4, 9]", output: "[[], [4], [9], [4, 9]]", explanation: "You can pick nothing, one of the two numbers, or both." },
            { input: "nums = [6]", output: "[[], [6]]", explanation: "The only number is either picked or not." },
        ],
        constraints: [
            "The list has 1 to 8 numbers, each from -10 to 10.",
            "No number is in the list twice.",
            "Each group must be in the answer exactly once. [4, 9] and [9, 4] are the same group.",
        ],
    },
    {
        id: "combination-sum",
        title: "Combination Sum",
        difficulty: "Medium",
        description: "You get a list of different numbers and a target. Return all combinations of these numbers that add up to the target. Each number can be used as many times as you like. Two combinations are different if some number is used more often in one of them. Return the combinations in any order. The order inside a combination does not matter either. Return an empty list if there are none.",
        examples: [
            { input: "nums = [2, 4, 5], target = 9", output: "[[2, 2, 5], [4, 5]]", explanation: "2 + 2 + 5 = 9 and 4 + 5 = 9. Nothing else adds up to 9." },
            { input: "nums = [7, 3], target = 5", output: "[]", explanation: "One 3 is too little, and two are already too much." },
        ],
        constraints: [
            "The list has 1 to 30 numbers, each from 2 to 40, and no number is in it twice.",
            "The target is from 1 to 40.",
            "There are never more than 150 combinations.",
        ],
    },
    {
        id: "permutations",
        title: "Permutations",
        difficulty: "Medium",
        description: "You get a list of different numbers. Return every order in which all of these numbers can be written down. Return these lists in any order.",
        examples: [
            { input: "nums = [4, 7]", output: "[[4, 7], [7, 4]]", explanation: "Either 4 or 7 comes first." },
            { input: "nums = [5]", output: "[[5]]", explanation: "One number has only one order." },
        ],
        constraints: [
            "The list has 1 to 5 numbers, each from -10 to 10.",
            "No number is in the list twice.",
        ],
    },
    {
        id: "subsets-ii",
        title: "Subsets II",
        difficulty: "Medium",
        description: "You get a list of numbers in which a number can appear more than once. Return every different group of numbers that can be picked from it, also the empty group and the group with all numbers. Two groups are the same if they hold the same numbers the same number of times. Return the groups in any order. The order of the numbers inside a group does not matter either.",
        examples: [
            { input: "nums = [3, 3]", output: "[[], [3], [3, 3]]", explanation: "It makes no difference which 3 is picked, so [3] is in the answer only once." },
            { input: "nums = [5, 2, 5]", output: "[[], [2], [5], [2, 5], [5, 5], [2, 5, 5]]", explanation: "A group can have no 5, one 5 or two, each time with or without the 2." },
        ],
        constraints: [
            "The list has 1 to 8 numbers, each from -10 to 10.",
            "Each group must be in the answer exactly once.",
        ],
    },
    {
        id: "combination-sum-ii",
        title: "Combination Sum II",
        difficulty: "Medium",
        description: "You get a list of numbers and a target. Return all different combinations of numbers from the list that add up to the target. Each item of the list can be used at most once in a combination, so a number can appear in it as often as it is in the list. Two combinations are the same if they hold the same numbers the same number of times. Return the combinations in any order. The order inside a combination does not matter either. Return an empty list if there are none.",
        examples: [
            { input: "nums = [3, 1, 3, 4, 2], target = 6", output: "[[1, 2, 3], [2, 4], [3, 3]]", explanation: "3 is in the list twice, so 3 + 3 works. 1 + 2 + 3 is one combination, no matter which 3 is used." },
            { input: "nums = [2, 2], target = 3", output: "[]", explanation: "One 2 is too little, and two are too much." },
        ],
        constraints: [
            "The list has 1 to 100 numbers, each from 1 to 50.",
            "The target is from 1 to 30.",
            "Each combination must be in the answer exactly once, and there are never more than 150.",
        ],
    },
    {
        id: "word-search",
        title: "Word Search",
        difficulty: "Medium",
        description: "You get a board of letters, one text for each row, and a word. Decide whether the word can be read on the board. Start at any letter. Each next letter of the word must be directly above, below, left or right of the one before it. No place on the board can be used twice for the word.",
        examples: [
            { input: 'board = ["HOUS", "XTEE", "LPAM"], word = "HOUSE"', output: "true", explanation: "HOUS is the first row, and the E is right below the S." },
            { input: 'board = ["AB", "CD"], word = "ABA"', output: "false", explanation: "The board has only one A, and it cannot be used twice." },
        ],
        constraints: [
            "The board has 1 to 6 rows and 1 to 6 columns. All rows have the same length.",
            "The word has 1 to 15 letters.",
            "The board and the word hold only the letters A to Z and a to z. Capital and small letters are different.",
        ],
    },
    {
        id: "palindrome-partitioning",
        title: "Palindrome Partitioning",
        difficulty: "Medium",
        description: "A palindrome is a text that reads the same forwards and backwards. Cut a text into pieces so that every piece is a palindrome. Return all ways to do this, each as the list of its pieces from left to right. Return the ways in any order.",
        examples: [
            { input: 's = "noon"', output: '[["n", "o", "o", "n"], ["n", "oo", "n"], ["noon"]]', explanation: "Single letters are always palindromes. Here oo and the whole text are palindromes too." },
            { input: 's = "ab"', output: '[["a", "b"]]', explanation: "ab is not a palindrome, so it has to be cut." },
        ],
        constraints: [
            "The text has 1 to 16 characters, all small letters from a to z.",
            "No piece is empty.",
            "There are never more than 150 ways.",
        ],
    },
    {
        id: "letter-combinations-of-a-phone-number",
        title: "Letter Combinations of a Phone Number",
        difficulty: "Medium",
        description: "On the keys of an old phone, each digit stands for some letters: 2 is abc, 3 is def, 4 is ghi, 5 is jkl, 6 is mno, 7 is pqrs, 8 is tuv and 9 is wxyz. You get a text of digits. Return all texts that you can make by writing one of its letters for each digit, in the order of the digits. Return them in any order. Return an empty list if there are no digits.",
        examples: [
            { input: 'digits = "53"', output: '["jd", "je", "jf", "kd", "ke", "kf", "ld", "le", "lf"]', explanation: "The first letter is j, k or l, and the second is d, e or f." },
            { input: 'digits = "9"', output: '["w", "x", "y", "z"]', explanation: "The key 9 has four letters." },
        ],
        constraints: [
            "The text has 0 to 4 characters.",
            "It holds only the digits 2 to 9. A digit can appear more than once.",
        ],
    },
    {
        id: "n-queens",
        title: "N Queens",
        difficulty: "Hard",
        description: "Put n queens on a chess board with n rows and n columns so that no two of them attack each other. Two queens attack each other when they are in the same row, in the same column or on the same diagonal line, no matter how far apart they are. Return all boards that work, in any order. A board is a list of n texts, one for each row from top to bottom, with Q for a queen and a dot for an empty place. Return an empty list if no board works.",
        examples: [
            { input: "n = 6", output: '[[".Q....", "...Q..", ".....Q", "Q.....", "..Q...", "....Q."], ["..Q...", ".....Q", ".Q....", "....Q.", "Q.....", "...Q.."], ["...Q..", "Q.....", "....Q.", ".Q....", ".....Q", "..Q..."], ["....Q.", "..Q...", "Q.....", ".....Q", "...Q..", ".Q...."]]', explanation: "These four boards are the only ones where no row, column or diagonal line has two queens." },
            { input: "n = 3", output: "[]", explanation: "The board is too small. After two queens, every free place is attacked." },
        ],
        constraints: [
            "n is from 1 to 8.",
            "Boards that are turned or mirrored count as different boards.",
        ],
    },
];
