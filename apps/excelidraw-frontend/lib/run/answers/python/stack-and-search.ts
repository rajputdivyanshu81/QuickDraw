export const STACK_AND_SEARCH: Record<string, string> = {
    "min-stack": `class MinStack:
    def __init__(self):
        self.items = []

    def push(self, value: int) -> None:
        smallest = min(value, self.items[-1][1]) if self.items else value
        self.items.append((value, smallest))

    def pop(self) -> None:
        self.items.pop()

    def top(self) -> int:
        return self.items[-1][0]

    def getMin(self) -> int:
        return self.items[-1][1]
`,
    "evaluate-reverse-polish-notation": `class Solution:
    def evaluate(self, tokens: list[str]) -> int:
        values = []
        for token in tokens:
            if token not in ("+", "-", "*", "/"):
                values.append(int(token))
                continue
            right = values.pop()
            left = values.pop()
            if token == "+":
                values.append(left + right)
            elif token == "-":
                values.append(left - right)
            elif token == "*":
                values.append(left * right)
            else:
                values.append(int(left / right))
        return values[0]
`,
    "generate-parentheses": `class Solution:
    def generateParentheses(self, pairs: int) -> list[str]:
        found = []

        def extend(text: str, opened: int, closed: int) -> None:
            if closed == pairs:
                found.append(text)
                return
            if opened < pairs:
                extend(text + "(", opened + 1, closed)
            if closed < opened:
                extend(text + ")", opened, closed + 1)

        extend("", 0, 0)
        return found
`,
    "daily-temperatures": `class Solution:
    def daysUntilWarmer(self, temperatures: list[int]) -> list[int]:
        days = [0] * len(temperatures)
        waiting = []
        for day, temperature in enumerate(temperatures):
            while waiting and temperatures[waiting[-1]] < temperature:
                earlier = waiting.pop()
                days[earlier] = day - earlier
            waiting.append(day)
        return days
`,
    "car-fleet": `class Solution:
    def countFleets(self, target: int, positions: list[int], speeds: list[int]) -> int:
        fleets = 0
        slowest = 0
        for position, speed in sorted(zip(positions, speeds), reverse=True):
            hours = (target - position) / speed
            if hours > slowest:
                slowest = hours
                fleets += 1
        return fleets
`,
    "largest-rectangle-in-histogram": `class Solution:
    def largestRectangle(self, heights: list[int]) -> int:
        best = 0
        rising = []
        for i, height in enumerate(heights + [0]):
            start = i
            while rising and rising[-1][1] >= height:
                start, higher = rising.pop()
                best = max(best, higher * (i - start))
            rising.append((start, height))
        return best
`,
    "binary-search": `from bisect import bisect_left


class Solution:
    def search(self, nums: list[int], target: int) -> int:
        i = bisect_left(nums, target)
        return i if i < len(nums) and nums[i] == target else -1
`,
    "search-matrix": `class Solution:
    def searchMatrix(self, matrix: list[list[int]], target: int) -> bool:
        columns = len(matrix[0])
        low, high = 0, len(matrix) * columns - 1
        while low <= high:
            middle = (low + high) // 2
            value = matrix[middle // columns][middle % columns]
            if value == target:
                return True
            if value < target:
                low = middle + 1
            else:
                high = middle - 1
        return False
`,
    "koko-eating-bananas": `class Solution:
    def lowestSpeed(self, piles: list[int], hours: int) -> int:
        low, high = 1, max(piles)
        while low < high:
            speed = (low + high) // 2
            if sum((pile + speed - 1) // speed for pile in piles) <= hours:
                high = speed
            else:
                low = speed + 1
        return low
`,
    "find-minimum-in-rotated-sorted-array": `class Solution:
    def findMinimum(self, nums: list[int]) -> int:
        low, high = 0, len(nums) - 1
        while low < high:
            middle = (low + high) // 2
            if nums[middle] > nums[high]:
                low = middle + 1
            else:
                high = middle
        return nums[low]
`,
    "time-based-key-value-store": `from bisect import bisect_right
from collections import defaultdict


class TimeMap:
    def __init__(self):
        self.times = defaultdict(list)
        self.values = defaultdict(list)

    def set(self, key: str, value: str, time: int) -> None:
        self.times[key].append(time)
        self.values[key].append(value)

    def get(self, key: str, time: int) -> str:
        i = bisect_right(self.times[key], time)
        return self.values[key][i - 1] if i else ""
`,
    "median-of-two-sorted-arrays": `class Solution:
    def findMedian(self, first: list[int], second: list[int]) -> float:
        if len(first) > len(second):
            first, second = second, first
        total = len(first) + len(second)
        half = (total + 1) // 2
        low, high = 0, len(first)
        while True:
            i = (low + high) // 2
            j = half - i
            first_left = first[i - 1] if i > 0 else float("-inf")
            first_right = first[i] if i < len(first) else float("inf")
            second_left = second[j - 1] if j > 0 else float("-inf")
            second_right = second[j] if j < len(second) else float("inf")
            if first_left > second_right:
                high = i - 1
            elif second_left > first_right:
                low = i + 1
            elif total % 2:
                return float(max(first_left, second_left))
            else:
                return (max(first_left, second_left) + min(first_right, second_right)) / 2
`,
    "single-number": `class Solution:
    def singleNumber(self, nums: list[int]) -> int:
        single = 0
        for num in nums:
            single ^= num
        return single
`,
    "number-of-one-bits": `class Solution:
    def countOnes(self, n: int) -> int:
        ones = 0
        while n:
            n &= n - 1
            ones += 1
        return ones
`,
    "counting-bits": `class Solution:
    def countBits(self, n: int) -> list[int]:
        counts = [0] * (n + 1)
        for i in range(1, n + 1):
            counts[i] = counts[i >> 1] + (i & 1)
        return counts
`,
    "reverse-bits": `class Solution:
    def reverseBits(self, n: int) -> int:
        result = 0
        for _ in range(32):
            result = result << 1 | n & 1
            n >>= 1
        return result
`,
    "missing-number": `class Solution:
    def missingNumber(self, nums: list[int]) -> int:
        n = len(nums)
        return n * (n + 1) // 2 - sum(nums)
`,
    "sum-of-two-integers": `class Solution:
    def getSum(self, first: int, second: int) -> int:
        mask = 0xFFFFFFFF
        first &= mask
        second &= mask
        while second:
            carry = (first & second) << 1 & mask
            first ^= second
            second = carry
        return first if first <= 0x7FFFFFFF else ~(first ^ mask)
`,
    "reverse-integer": `class Solution:
    def reverseInteger(self, x: int) -> int:
        result = int(str(abs(x))[::-1])
        if x < 0:
            result = -result
        return result if -2 ** 31 <= result < 2 ** 31 else 0
`,
};
