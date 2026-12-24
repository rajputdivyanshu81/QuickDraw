export const GREEDY_AND_INTERVALS: Record<string, string> = {
    "maximum-subarray": `class Solution:
    def maxSubarray(self, nums: list[int]) -> int:
        best = current = nums[0]
        for num in nums[1:]:
            current = max(num, current + num)
            best = max(best, current)
        return best
`,
    "jump-game": `class Solution:
    def canReachEnd(self, nums: list[int]) -> bool:
        furthest = 0
        for i, steps in enumerate(nums):
            if i > furthest:
                return False
            furthest = max(furthest, i + steps)
        return True
`,
    "jump-game-two": `class Solution:
    def fewestJumps(self, nums: list[int]) -> int:
        jumps = end = furthest = 0
        for i in range(len(nums) - 1):
            furthest = max(furthest, i + nums[i])
            if i == end:
                jumps += 1
                end = furthest
        return jumps
`,
    "gas-station": `class Solution:
    def startStation(self, gas: list[int], cost: list[int]) -> int:
        if sum(gas) < sum(cost):
            return -1
        start = tank = 0
        for i in range(len(gas)):
            tank += gas[i] - cost[i]
            if tank < 0:
                start = i + 1
                tank = 0
        return start
`,
    "hand-of-straights": `from collections import Counter


class Solution:
    def canGroup(self, hand: list[int], size: int) -> bool:
        if len(hand) % size:
            return False
        left = Counter(hand)
        for first in sorted(left):
            groups = left[first]
            if not groups:
                continue
            for card in range(first, first + size):
                if left[card] < groups:
                    return False
                left[card] -= groups
        return True
`,
    "merge-triplets": `class Solution:
    def canMakeTarget(self, triplets: list[list[int]], target: list[int]) -> bool:
        found = set()
        for triplet in triplets:
            if any(value > wanted for value, wanted in zip(triplet, target)):
                continue
            for i in range(3):
                if triplet[i] == target[i]:
                    found.add(i)
        return len(found) == 3
`,
    "partition-labels": `class Solution:
    def partSizes(self, s: str) -> list[int]:
        last = {char: i for i, char in enumerate(s)}
        sizes = []
        start = end = 0
        for i, char in enumerate(s):
            end = max(end, last[char])
            if i == end:
                sizes.append(end - start + 1)
                start = i + 1
        return sizes
`,
    "valid-parenthesis-string": `class Solution:
    def canBalance(self, s: str) -> bool:
        low = high = 0
        for char in s:
            low += 1 if char == "(" else -1
            high += -1 if char == ")" else 1
            if high < 0:
                return False
            low = max(low, 0)
        return low == 0
`,
    "insert-interval": `class Solution:
    def insertInterval(self, intervals: list[list[int]], added: list[int]) -> list[list[int]]:
        start, end = added
        before = [one for one in intervals if one[1] < start]
        after = [one for one in intervals if one[0] > end]
        joined = intervals[len(before):len(intervals) - len(after)]
        if joined:
            start = min(start, joined[0][0])
            end = max(end, joined[-1][1])
        return before + [[start, end]] + after
`,
    "merge-intervals": `class Solution:
    def mergeIntervals(self, intervals: list[list[int]]) -> list[list[int]]:
        merged = []
        for start, end in sorted(intervals):
            if merged and start <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], end)
            else:
                merged.append([start, end])
        return merged
`,
    "non-overlapping-intervals": `class Solution:
    def fewestRemovals(self, intervals: list[list[int]]) -> int:
        kept = 0
        last = float("-inf")
        for start, end in sorted(intervals, key=lambda one: one[1]):
            if start >= last:
                kept += 1
                last = end
        return len(intervals) - kept
`,
    "meeting-rooms": `class Solution:
    def canAttendAll(self, intervals: list[list[int]]) -> bool:
        meetings = sorted(intervals)
        return all(first[1] <= second[0] for first, second in zip(meetings, meetings[1:]))
`,
    "meeting-rooms-two": `import heapq


class Solution:
    def fewestRooms(self, intervals: list[list[int]]) -> int:
        rooms = []
        for start, end in sorted(intervals):
            if rooms and rooms[0] <= start:
                heapq.heapreplace(rooms, end)
            else:
                heapq.heappush(rooms, end)
        return len(rooms)
`,
    "minimum-interval-for-each-query": `import heapq


class Solution:
    def smallestIntervals(self, intervals: list[list[int]], queries: list[int]) -> list[int]:
        intervals = sorted(intervals)
        heap = []
        sizes = {}
        i = 0
        for query in sorted(set(queries)):
            while i < len(intervals) and intervals[i][0] <= query:
                left, right = intervals[i]
                heapq.heappush(heap, (right - left + 1, right))
                i += 1
            while heap and heap[0][1] < query:
                heapq.heappop(heap)
            sizes[query] = heap[0][0] if heap else -1
        return [sizes[query] for query in queries]
`,
};
