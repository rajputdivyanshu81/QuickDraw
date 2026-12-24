export const DYNAMIC_PROGRAMMING: Record<string, string> = {
    "climbing-stairs": `class Solution:
    def climbStairs(self, steps: int) -> int:
        before, now = 1, 1
        for _ in range(steps - 1):
            before, now = now, before + now
        return now
`,
    "min-cost-climbing-stairs": `class Solution:
    def minCost(self, costs: list[int]) -> int:
        before = last = 0
        for cost in costs:
            before, last = last, cost + min(before, last)
        return min(before, last)
`,
    "house-robber": `class Solution:
    def rob(self, money: list[int]) -> int:
        before = best = 0
        for amount in money:
            before, best = best, max(best, before + amount)
        return best
`,
    "house-robber-ii": `class Solution:
    def robCircle(self, money: list[int]) -> int:
        if len(money) == 1:
            return money[0]
        return max(self.rob_row(money[1:]), self.rob_row(money[:-1]))

    def rob_row(self, money: list[int]) -> int:
        before = best = 0
        for amount in money:
            before, best = best, max(best, before + amount)
        return best
`,
    "longest-palindromic-substring": `class Solution:
    def longestPalindrome(self, text: str) -> str:
        start = length = 0
        for middle in range(len(text)):
            for left, right in ((middle, middle), (middle, middle + 1)):
                while left >= 0 and right < len(text) and text[left] == text[right]:
                    left -= 1
                    right += 1
                found = right - left - 1
                if found > length or (found == length and left + 1 < start):
                    start, length = left + 1, found
        return text[start:start + length]
`,
    "palindromic-substrings": `class Solution:
    def countPalindromes(self, text: str) -> int:
        size = len(text)
        count = 0
        same = [[False] * size for _ in range(size)]
        for start in reversed(range(size)):
            for end in range(start, size):
                if text[start] == text[end] and (end - start < 2 or same[start + 1][end - 1]):
                    same[start][end] = True
                    count += 1
        return count
`,
    "decode-ways": `class Solution:
    def countMessages(self, digits: str) -> int:
        before, now = 0, 1
        for i, digit in enumerate(digits):
            ways = now if digit != "0" else 0
            if i > 0 and 10 <= int(digits[i - 1:i + 1]) <= 26:
                ways += before
            before, now = now, ways
        return now
`,
    "maximum-product-subarray": `class Solution:
    def maxProduct(self, nums: list[int]) -> int:
        best = highest = lowest = nums[0]
        for num in nums[1:]:
            ends = (num, highest * num, lowest * num)
            highest, lowest = max(ends), min(ends)
            best = max(best, highest)
        return best
`,
    "word-break": `class Solution:
    def canCut(self, text: str, words: list[str]) -> bool:
        reached = [True] + [False] * len(text)
        for end in range(1, len(text) + 1):
            reached[end] = any(
                len(word) <= end and reached[end - len(word)] and text.startswith(word, end - len(word))
                for word in words
            )
        return reached[-1]
`,
    "longest-increasing-subsequence": `from bisect import bisect_left


class Solution:
    def longestIncreasing(self, nums: list[int]) -> int:
        ends = []
        for num in nums:
            place = bisect_left(ends, num)
            if place == len(ends):
                ends.append(num)
            else:
                ends[place] = num
        return len(ends)
`,
    "partition-equal-subset-sum": `class Solution:
    def canSplit(self, nums: list[int]) -> bool:
        total = sum(nums)
        if total % 2:
            return False
        sums = {0}
        for num in nums:
            sums |= {one + num for one in sums if one + num <= total // 2}
        return total // 2 in sums
`,
    "unique-paths": `from math import comb


class Solution:
    def countPaths(self, rows: int, columns: int) -> int:
        return comb(rows + columns - 2, rows - 1)
`,
    "longest-common-subsequence": `class Solution:
    def longestCommon(self, first: str, second: str) -> int:
        above = [0] * (len(second) + 1)
        for a in first:
            row = [0]
            for i, b in enumerate(second):
                row.append(above[i] + 1 if a == b else max(above[i + 1], row[i]))
            above = row
        return above[-1]
`,
    "best-time-to-buy-and-sell-stock-with-cooldown": `class Solution:
    def maxProfit(self, prices: list[int]) -> int:
        holding = -prices[0]
        sold = free = 0
        for price in prices[1:]:
            holding, sold, free = max(holding, free - price), holding + price, max(free, sold)
        return max(sold, free)
`,
    "coin-change-ii": `class Solution:
    def countSets(self, coins: list[int], amount: int) -> int:
        ways = [1] + [0] * amount
        for coin in coins:
            for total in range(coin, amount + 1):
                ways[total] += ways[total - coin]
        return ways[amount]
`,
    "target-sum": `from collections import Counter


class Solution:
    def countWays(self, nums: list[int], target: int) -> int:
        ways = Counter({0: 1})
        for num in nums:
            after = Counter()
            for total, count in ways.items():
                after[total + num] += count
                after[total - num] += count
            ways = after
        return ways[target]
`,
    "interleaving-string": `class Solution:
    def isMix(self, first: str, second: str, mix: str) -> bool:
        if len(first) + len(second) != len(mix):
            return False
        used = {0}
        for i, char in enumerate(mix):
            after = set()
            for a in used:
                b = i - a
                if a < len(first) and first[a] == char:
                    after.add(a + 1)
                if b < len(second) and second[b] == char:
                    after.add(a)
            used = after
        return bool(used)
`,
    "longest-increasing-path-in-a-matrix": `class Solution:
    def longestPath(self, grid: list[list[int]]) -> int:
        rows, columns = len(grid), len(grid[0])
        length = [[1] * columns for _ in range(rows)]
        cells = sorted((grid[r][c], r, c) for r in range(rows) for c in range(columns))
        for value, r, c in cells:
            for y, x in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                if 0 <= y < rows and 0 <= x < columns and grid[y][x] < value:
                    length[r][c] = max(length[r][c], length[y][x] + 1)
        return max(map(max, length))
`,
    "distinct-subsequences": `class Solution:
    def countKept(self, text: str, target: str) -> int:
        ways = [1] + [0] * len(target)
        for char in text:
            for i in reversed(range(len(target))):
                if target[i] == char:
                    ways[i + 1] += ways[i]
        return ways[-1]
`,
    "edit-distance": `class Solution:
    def fewestChanges(self, first: str, second: str) -> int:
        above = list(range(len(second) + 1))
        for i, a in enumerate(first):
            row = [i + 1]
            for j, b in enumerate(second):
                row.append(above[j] if a == b else 1 + min(above[j], above[j + 1], row[j]))
            above = row
        return above[-1]
`,
    "burst-balloons": `class Solution:
    def mostPoints(self, balloons: list[int]) -> int:
        row = [1, *balloons, 1]
        most = [[0] * len(row) for _ in row]
        for width in range(2, len(row)):
            for left in range(len(row) - width):
                right = left + width
                most[left][right] = max(
                    most[left][last] + row[left] * row[last] * row[right] + most[last][right]
                    for last in range(left + 1, right)
                )
        return most[0][-1]
`,
    "regular-expression-matching": `from functools import cache


class Solution:
    def fits(self, text: str, pattern: str) -> bool:
        @cache
        def rest(i: int, j: int) -> bool:
            if j == len(pattern):
                return i == len(text)
            same = i < len(text) and pattern[j] in (text[i], ".")
            if j + 1 < len(pattern) and pattern[j + 1] == "*":
                return rest(i, j + 2) or (same and rest(i + 1, j))
            return same and rest(i + 1, j + 1)

        return rest(0, 0)
`,
};
