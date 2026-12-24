import type { DsaProblem } from "./types";

export const GRAPHS: DsaProblem[] = [
    {
        id: "max-area-of-island",
        title: "Max Area of Island",
        difficulty: "Medium",
        description: "A map is a grid of 1 for land and 0 for water. Pieces of land that touch at the top, bottom, left or right belong to the same island. Pieces that touch only at a corner do not. The area of an island is its number of pieces. Return the area of the largest island, or 0 if there is no land.",
        examples: [
            { input: "grid = [[1, 1, 0, 1], [0, 1, 0, 1], [0, 1, 0, 0]]", output: "4", explanation: "The island on the left has 4 pieces and the one on the right has 2." },
            { input: "grid = [[0, 0, 0]]", output: "0", explanation: "There is only water." },
        ],
        constraints: [
            "The grid has 1 to 50 rows and 1 to 50 columns.",
            "Everything outside the grid is water.",
        ],
    },
    {
        id: "pacific-atlantic-water-flow",
        title: "Pacific Atlantic Water Flow",
        difficulty: "Medium",
        description: "A grid holds the height of each cell of an island. The Pacific touches the whole top edge and the whole left edge. The Atlantic touches the whole bottom edge and the whole right edge. Rain flows from a cell to the cell above, below, left or right of it when that cell is equally high or lower, and from a cell at an edge into the ocean there. Return every cell from which rain can reach both oceans, as [row, column] counted from 0. Return them in any order.",
        examples: [
            { input: "heights = [[3, 1, 2], [2, 4, 1], [5, 2, 3]]", output: "[[0, 2], [1, 1], [2, 0]]", explanation: "Two corners touch both oceans. From the 4 in the middle, rain flows up to a 1 at the Pacific and right to a 1 at the Atlantic." },
            { input: "heights = [[1, 2], [4, 3]]", output: "[[0, 1], [1, 0], [1, 1]]", explanation: "Rain on the 3 flows up to the 2, which touches the Pacific. Rain on the 1 cannot leave it to the right or down." },
        ],
        constraints: [
            "The grid has 1 to 200 rows and 1 to 200 columns.",
            "Heights are from 0 to 100,000.",
        ],
    },
    {
        id: "surrounded-regions",
        title: "Surrounded Regions",
        difficulty: "Medium",
        description: "A board is a grid of 1 for an open cell and 0 for a wall. Open cells that touch at the top, bottom, left or right form a region. A region is surrounded when none of its cells lies at the edge of the board. Turn every cell of every surrounded region into a wall. Change the board itself and return nothing. The examples show the board after the change.",
        examples: [
            { input: "board = [[0, 0, 0, 0], [0, 1, 1, 0], [0, 0, 0, 1], [0, 1, 0, 0]]", output: "[[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]]", explanation: "The region of two cells is surrounded. It touches the open cell on the right only at a corner. The other two open cells lie at the edge, so they stay." },
            { input: "board = [[0, 1, 0], [0, 1, 0], [0, 0, 0]]", output: "[[0, 1, 0], [0, 1, 0], [0, 0, 0]]", explanation: "The only region has a cell in the top row, so nothing changes." },
        ],
        constraints: [
            "The board has 1 to 200 rows and 1 to 200 columns.",
        ],
    },
    {
        id: "rotting-oranges",
        title: "Rotting Oranges",
        difficulty: "Medium",
        description: "A box is a grid with 0 for an empty place, 1 for a fresh orange and 2 for a rotten one. Every minute, each fresh orange directly above, below, left or right of a rotten one becomes rotten too. Return the number of minutes until no fresh orange is left, or -1 if some oranges stay fresh forever. If there is no fresh orange at the start, return 0.",
        examples: [
            { input: "grid = [[2, 1, 0], [0, 1, 1], [1, 1, 0]]", output: "4", explanation: "The orange at the bottom left is the last one. The rot needs 4 steps to get there." },
            { input: "grid = [[2, 1], [0, 0], [1, 1]]", output: "-1", explanation: "The empty row keeps the two oranges at the bottom fresh." },
        ],
        constraints: [
            "The grid has 1 to 100 rows and 1 to 100 columns.",
        ],
    },
    {
        id: "walls-and-gates",
        title: "Walls and Gates",
        difficulty: "Medium",
        description: "A building is a grid with -1 for a wall, 0 for a gate and 2147483647 for an empty room. A step goes to the cell above, below, left or right, and nobody can walk through a wall. Replace the value of each empty room by the number of steps to its nearest gate. A room from which no gate can be reached keeps 2147483647. Change the grid itself and return nothing. The examples show the grid after the change.",
        examples: [
            { input: "rooms = [[2147483647, -1, 0], [2147483647, 2147483647, 2147483647]]", output: "[[4, -1, 0], [3, 2, 1]]", explanation: "The room at the top left is 4 steps away from the gate, because the way goes around the wall." },
            { input: "rooms = [[0, 2147483647, -1, 2147483647]]", output: "[[0, 1, -1, 2147483647]]", explanation: "The wall cuts the last room off, so it keeps its value." },
        ],
        constraints: [
            "The grid has 1 to 250 rows and 1 to 250 columns.",
            "It holds no other values than these three.",
        ],
    },
    {
        id: "course-schedule-ii",
        title: "Course Schedule II",
        difficulty: "Medium",
        description: "A school has courses numbered from 0. A pair [a, b] means that course b must be finished before course a can start. Return an order in which one student can take all of the courses, one after the other. If there is no such order, return an empty list.",
        examples: [
            { input: "courses = 4, pairs = [[0, 2], [1, 0], [3, 1]]", output: "[2, 0, 1, 3]", explanation: "Course 2 needs nothing. Then 0 can start, after it 1, and 3 is the last." },
            { input: "courses = 3, pairs = [[1, 0], [2, 1], [1, 2]]", output: "[]", explanation: "Courses 1 and 2 each need the other one first." },
        ],
        constraints: [
            "There are 1 to 2,000 courses and up to 5,000 pairs.",
            "The two courses of a pair are different, and no pair appears twice.",
            "There is never more than one order that works.",
        ],
    },
    {
        id: "redundant-connection",
        title: "Redundant Connection",
        difficulty: "Medium",
        description: "Some computers are numbered from 1. They were joined by cables so that there was exactly one way between any two of them. Then one more cable was added between two computers that had no direct cable yet. You get all cables as pairs of computers, in no special order. Return the cable that can be taken away so that there is again exactly one way between any two computers. If there are several, return the one that comes last in the list. Return the pair as it is written there.",
        examples: [
            { input: "cables = [[1, 2], [2, 3], [3, 4], [2, 4], [4, 5]]", output: "[2, 4]", explanation: "Any cable between 2, 3 and 4 could go, and [2, 4] is the last of them. Without [4, 5], computer 5 would be cut off." },
            { input: "cables = [[5, 1], [1, 2], [3, 4], [2, 3], [4, 1]]", output: "[4, 1]", explanation: "Computers 1, 2, 3 and 4 form a circle, and [4, 1] is its last cable in the list." },
        ],
        constraints: [
            "There are 3 to 1,000 computers and as many cables as computers.",
            "A cable joins two different computers, and no two computers are joined directly twice.",
        ],
    },
    {
        id: "number-of-connected-components",
        title: "Number of Connected Components in an Undirected Graph",
        difficulty: "Medium",
        description: "A graph has nodes numbered from 0. Each edge [a, b] joins two nodes and can be used in both directions. Two nodes belong to the same component when you can get from one to the other along edges. Return the number of components. A node without edges is a component by itself.",
        examples: [
            { input: "nodes = 5, edges = [[0, 3], [3, 4]]", output: "3", explanation: "Nodes 0, 3 and 4 are together. Nodes 1 and 2 are alone." },
            { input: "nodes = 4, edges = [[0, 1], [2, 3], [1, 2]]", output: "1", explanation: "The edge between 1 and 2 joins the two halves." },
        ],
        constraints: [
            "There are 1 to 2,000 nodes and up to 5,000 edges.",
            "An edge joins two different nodes, and no two nodes are joined by more than one edge.",
        ],
    },
    {
        id: "graph-valid-tree",
        title: "Graph Valid Tree",
        difficulty: "Medium",
        description: "A graph has nodes numbered from 0. Each edge [a, b] joins two nodes and can be used in both directions. The graph is a tree when every node can be reached from every other node and no edges form a circle. Decide whether it is a tree.",
        examples: [
            { input: "nodes = 5, edges = [[0, 2], [2, 1], [2, 4], [4, 3]]", output: "true", explanation: "All five nodes are joined, and there is only one way between any two of them." },
            { input: "nodes = 4, edges = [[0, 1], [1, 2], [2, 3], [3, 1]]", output: "false", explanation: "Nodes 1, 2 and 3 form a circle." },
        ],
        constraints: [
            "There are 1 to 2,000 nodes and up to 5,000 edges.",
            "An edge joins two different nodes, and no two nodes are joined by more than one edge.",
            "One node without edges is a tree.",
        ],
    },
    {
        id: "word-ladder",
        title: "Word Ladder",
        difficulty: "Hard",
        description: "You get a start word, a target word and a list of words. A ladder begins with the start word and ends with the target. Each word after the first differs from the one before it in exactly one letter, and has to be in the list. Return the number of words in the shortest ladder, with the start and the target counted too. Return 0 if there is no ladder.",
        examples: [
            { input: 'start = "warm", target = "cold", words = ["worm", "word", "ward", "cord", "cold", "card"]', output: "5", explanation: "One of the shortest ladders is warm, ward, word, cord, cold." },
            { input: 'start = "red", target = "tan", words = ["bed", "ted", "tad"]', output: "0", explanation: "The target is not in the list, so no ladder can end with it." },
        ],
        constraints: [
            "All words have the same length, from 1 to 10, and use only the small letters a to z.",
            "The list has 1 to 5,000 words, and no word is in it twice.",
            "The start and the target are different. The start does not have to be in the list.",
        ],
    },
    {
        id: "reconstruct-itinerary",
        title: "Reconstruct Itinerary",
        difficulty: "Hard",
        description: "You get the flight tickets of one traveller in no special order. A ticket [a, b] is for one flight from airport a to airport b. The trip started at the airport JFK, and every ticket was used exactly once. Return the airports in the order of the trip, from the first to the last. If several trips are possible, return the one that is smallest in the alphabet: at the first place where two trips differ, the airport that comes earlier in the alphabet wins.",
        examples: [
            { input: 'tickets = [["MAD", "OSL"], ["JFK", "MAD"], ["OSL", "DUB"]]', output: '["JFK", "MAD", "OSL", "DUB"]', explanation: "Each flight starts where the one before it ended." },
            { input: 'tickets = [["JFK", "KUL"], ["JFK", "NRT"], ["NRT", "JFK"]]', output: '["JFK", "NRT", "JFK", "KUL"]', explanation: "KUL comes earlier in the alphabet than NRT, but no ticket leaves KUL, so the other two could not be used after it." },
        ],
        constraints: [
            "There are 1 to 300 tickets.",
            "Every airport is a text of 3 capital letters, and the two airports of a ticket are different.",
            "The same ticket can be in the list more than once. Each copy has to be used.",
            "There is always at least one possible trip.",
        ],
    },
    {
        id: "min-cost-to-connect-all-points",
        title: "Min Cost to Connect All Points",
        difficulty: "Medium",
        description: "You get points on a map as [x, y]. Joining two points costs the difference of their x values plus the difference of their y values, both without a minus sign. Join points until there is a way between any two of them, directly or over other points. Return the lowest total cost.",
        examples: [
            { input: "points = [[0, 0], [2, 1], [6, 1], [2, 3]]", output: "9", explanation: "Joining [2, 1] with each of the other three costs 3 + 4 + 2 = 9." },
            { input: "points = [[-3, 0], [4, 0], [0, 0]]", output: "7", explanation: "Both outer points are joined with [0, 0], for 3 + 4 = 7." },
        ],
        constraints: [
            "There are 1 to 1,000 points, and no two are the same. A single point costs 0.",
            "Each x and y is a whole number from -100,000 to 100,000.",
        ],
    },
    {
        id: "network-delay-time",
        title: "Network Delay Time",
        difficulty: "Medium",
        description: "The nodes of a network are numbered from 1. A connection [a, b, t] carries a signal from node a to node b in t seconds, and only in that direction. One node sends a signal, and every node that gets it passes it on at once over all of its connections. Return the number of seconds until every node has the signal, or -1 if some node never gets it.",
        examples: [
            { input: "times = [[1, 2, 4], [1, 3, 1], [3, 2, 2], [2, 4, 3]], nodes = 4, start = 1", output: "6", explanation: "Node 3 has the signal after 1 second, node 2 after 3 seconds, by way of node 3, and node 4 after 6 seconds." },
            { input: "times = [[1, 2, 3], [3, 2, 1]], nodes = 3, start = 1", output: "-1", explanation: "No connection leads to node 3." },
        ],
        constraints: [
            "There are 1 to 100 nodes and up to 6,000 connections.",
            "The time of a connection is a whole number from 0 to 100.",
            "A connection joins two different nodes, and there is at most one from a to b.",
            "The node that starts has the signal after 0 seconds.",
        ],
    },
    {
        id: "swim-in-rising-water",
        title: "Swim in Rising Water",
        difficulty: "Hard",
        description: "A square grid holds the height of the ground in each cell. It starts to rain, and after t minutes the water stands at height t everywhere. You can swim from a cell to the one above, below, left or right of it as soon as neither of the two cells is higher than the water. Swimming takes no time. Return the smallest number of minutes after which you can get from the top left cell to the bottom right one.",
        examples: [
            { input: "grid = [[0, 4, 8], [1, 7, 5], [2, 3, 6]]", output: "6", explanation: "The way over 0, 1, 2, 3, 6 is open when the water stands at 6. The last cell itself has that height, so it cannot be earlier." },
            { input: "grid = [[1, 3], [2, 0]]", output: "2", explanation: "Going down over the 2 is open one minute before going right over the 3." },
        ],
        constraints: [
            "The grid has 1 to 50 rows and as many columns.",
            "With n rows, the heights are the numbers from 0 to n * n - 1, each exactly once.",
            "With a single cell you are already there, so the answer is 0.",
        ],
    },
    {
        id: "alien-dictionary",
        title: "Alien Dictionary",
        difficulty: "Hard",
        description: "A language uses small letters from a to z, but its alphabet has another order that you do not know. You get a list of its words, sorted by that alphabet. At the first place where two words differ, the word with the earlier letter comes first. A word comes before any longer word that begins with it. Return all letters that appear in the words as one text, in the order of the alphabet. Return an empty text if no order fits the list.",
        examples: [
            { input: 'words = ["ba", "bc", "ab", "ca"]', output: '"bac"', explanation: "The first two words put a before c. The second and the third put b before a." },
            { input: 'words = ["ab", "cb", "ad"]', output: '""', explanation: "The first two words put a before c, and the last two put c before a." },
        ],
        constraints: [
            "The list has 1 to 200 words of 1 to 100 letters each.",
            "The same word can be in the list more than once.",
            "There is never more than one order that fits.",
        ],
    },
    {
        id: "cheapest-flights-within-k-stops",
        title: "Cheapest Flights Within K Stops",
        difficulty: "Medium",
        description: "Some cities are numbered from 0. A flight [a, b, p] goes from city a to city b, only in that direction, and costs p. Return the lowest total price to get from the start to the target with at most the given number of stops. Every city where you change between two flights is one stop. Return -1 if there is no such trip.",
        examples: [
            { input: "cities = 4, flights = [[0, 1, 20], [1, 2, 20], [2, 3, 20], [0, 2, 70], [1, 3, 90]], start = 0, target = 3, stops = 1", output: "90", explanation: "Flying over city 2 costs 70 + 20 = 90, and over city 1 it costs 110. The trip for 60 has two stops." },
            { input: "cities = 3, flights = [[0, 1, 50], [1, 2, 50]], start = 0, target = 2, stops = 0", output: "-1", explanation: "No direct flight goes from 0 to 2." },
        ],
        constraints: [
            "There are 2 to 100 cities and up to 5,000 flights.",
            "Prices are whole numbers from 1 to 10,000.",
            "A flight joins two different cities, and there is at most one from a to b.",
            "The start and the target are different. The number of stops is from 0 to 99.",
        ],
    },
];
