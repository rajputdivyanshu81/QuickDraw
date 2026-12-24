export const HEAP_AND_BACKTRACKING: Record<string, string> = {
    "kth-largest-element-in-a-stream": `import heapq


class KthLargest:
    def __init__(self, k: int, nums: list[int]):
        self.k = k
        self.largest = []
        for num in nums:
            self.add(num)

    def add(self, value: int) -> int:
        heapq.heappush(self.largest, value)
        if len(self.largest) > self.k:
            heapq.heappop(self.largest)
        return self.largest[0]
`,
    "last-stone-weight": `import heapq


class Solution:
    def lastStoneWeight(self, stones: list[int]) -> int:
        heap = [-stone for stone in stones]
        heapq.heapify(heap)
        while len(heap) > 1:
            first = heapq.heappop(heap)
            second = heapq.heappop(heap)
            if first != second:
                heapq.heappush(heap, first - second)
        return -heap[0] if heap else 0
`,
    "k-closest-points-to-origin": `import heapq


class Solution:
    def kClosest(self, points: list[list[int]], k: int) -> list[list[int]]:
        return heapq.nsmallest(k, points, key=lambda point: point[0] ** 2 + point[1] ** 2)
`,
    "kth-largest-element-in-an-array": `import heapq


class Solution:
    def findKthLargest(self, nums: list[int], k: int) -> int:
        largest = nums[:k]
        heapq.heapify(largest)
        for num in nums[k:]:
            if num > largest[0]:
                heapq.heapreplace(largest, num)
        return largest[0]
`,
    "task-scheduler": `from collections import Counter


class Solution:
    def leastSlots(self, tasks: list[str], pause: int) -> int:
        counts = Counter(tasks).values()
        most = max(counts)
        last_round = sum(count == most for count in counts)
        return max(len(tasks), (most - 1) * (pause + 1) + last_round)
`,
    "design-twitter": `import heapq
from collections import defaultdict
from itertools import islice


class Twitter:
    def __init__(self):
        self.time = 0
        self.tweets = defaultdict(list)
        self.following = defaultdict(set)

    def postTweet(self, user: int, tweet: int) -> None:
        self.time += 1
        self.tweets[user].append((self.time, tweet))

    def getNewsFeed(self, user: int) -> list[int]:
        newest = [reversed(self.tweets[one]) for one in (user, *self.following[user])]
        return [tweet for _, tweet in islice(heapq.merge(*newest, reverse=True), 10)]

    def follow(self, user: int, other: int) -> None:
        self.following[user].add(other)

    def unfollow(self, user: int, other: int) -> None:
        self.following[user].discard(other)
`,
    "find-median-from-data-stream": `import heapq


class MedianFinder:
    def __init__(self):
        self.lower = []
        self.upper = []

    def addNum(self, num: int) -> None:
        heapq.heappush(self.upper, -heapq.heappushpop(self.lower, -num))
        if len(self.upper) > len(self.lower):
            heapq.heappush(self.lower, -heapq.heappop(self.upper))

    def findMedian(self) -> float:
        if len(self.lower) > len(self.upper):
            return -self.lower[0]
        return (self.upper[0] - self.lower[0]) / 2
`,
    "subsets": `class Solution:
    def subsets(self, nums: list[int]) -> list[list[int]]:
        found = []
        picked = []

        def choose(i: int) -> None:
            if i == len(nums):
                found.append(picked[:])
                return
            choose(i + 1)
            picked.append(nums[i])
            choose(i + 1)
            picked.pop()

        choose(0)
        return found
`,
    "combination-sum": `class Solution:
    def combinationSum(self, nums: list[int], target: int) -> list[list[int]]:
        nums = sorted(nums)
        found = []
        picked = []

        def choose(start: int, left: int) -> None:
            if left == 0:
                found.append(picked[:])
                return
            for i in range(start, len(nums)):
                if nums[i] > left:
                    break
                picked.append(nums[i])
                choose(i, left - nums[i])
                picked.pop()

        choose(0, target)
        return found
`,
    "permutations": `class Solution:
    def permute(self, nums: list[int]) -> list[list[int]]:
        found = []
        picked = []
        used = [False] * len(nums)

        def choose() -> None:
            if len(picked) == len(nums):
                found.append(picked[:])
                return
            for i, num in enumerate(nums):
                if used[i]:
                    continue
                used[i] = True
                picked.append(num)
                choose()
                picked.pop()
                used[i] = False

        choose()
        return found
`,
    "subsets-ii": `class Solution:
    def subsetsWithDup(self, nums: list[int]) -> list[list[int]]:
        nums = sorted(nums)
        found = []
        picked = []

        def choose(start: int) -> None:
            found.append(picked[:])
            for i in range(start, len(nums)):
                if i > start and nums[i] == nums[i - 1]:
                    continue
                picked.append(nums[i])
                choose(i + 1)
                picked.pop()

        choose(0)
        return found
`,
    "combination-sum-ii": `class Solution:
    def combinationSum(self, nums: list[int], target: int) -> list[list[int]]:
        nums = sorted(nums)
        found = []
        picked = []

        def choose(start: int, left: int) -> None:
            if left == 0:
                found.append(picked[:])
                return
            for i in range(start, len(nums)):
                if nums[i] > left:
                    break
                if i > start and nums[i] == nums[i - 1]:
                    continue
                picked.append(nums[i])
                choose(i + 1, left - nums[i])
                picked.pop()

        choose(0, target)
        return found
`,
    "word-search": `class Solution:
    def exist(self, board: list[str], word: str) -> bool:
        rows, columns = len(board), len(board[0])
        used = set()

        def find(row: int, column: int, i: int) -> bool:
            if i == len(word):
                return True
            if not (0 <= row < rows and 0 <= column < columns):
                return False
            if (row, column) in used or board[row][column] != word[i]:
                return False
            used.add((row, column))
            found = (
                find(row + 1, column, i + 1)
                or find(row - 1, column, i + 1)
                or find(row, column + 1, i + 1)
                or find(row, column - 1, i + 1)
            )
            used.remove((row, column))
            return found

        return any(find(row, column, 0) for row in range(rows) for column in range(columns))
`,
    "palindrome-partitioning": `class Solution:
    def partition(self, s: str) -> list[list[str]]:
        found = []
        pieces = []

        def cut(start: int) -> None:
            if start == len(s):
                found.append(pieces[:])
                return
            for end in range(start + 1, len(s) + 1):
                piece = s[start:end]
                if piece == piece[::-1]:
                    pieces.append(piece)
                    cut(end)
                    pieces.pop()

        cut(0)
        return found
`,
    "letter-combinations-of-a-phone-number": `class Solution:
    def letterCombinations(self, digits: str) -> list[str]:
        if not digits:
            return []
        keys = {
            "2": "abc", "3": "def", "4": "ghi", "5": "jkl",
            "6": "mno", "7": "pqrs", "8": "tuv", "9": "wxyz",
        }
        texts = [""]
        for digit in digits:
            texts = [text + letter for text in texts for letter in keys[digit]]
        return texts
`,
    "n-queens": `class Solution:
    def solveNQueens(self, n: int) -> list[list[str]]:
        boards = []
        queens = []
        columns, falling, rising = set(), set(), set()

        def place(row: int) -> None:
            if row == n:
                boards.append(["." * column + "Q" + "." * (n - column - 1) for column in queens])
                return
            for column in range(n):
                if column in columns or row - column in falling or row + column in rising:
                    continue
                queens.append(column)
                columns.add(column)
                falling.add(row - column)
                rising.add(row + column)
                place(row + 1)
                queens.pop()
                columns.remove(column)
                falling.remove(row - column)
                rising.remove(row + column)

        place(0)
        return boards
`,
};
