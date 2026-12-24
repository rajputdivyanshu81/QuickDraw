/** One good solution for every problem in config/dsa-tests.ts. Only for tests: never import it in the site. */
const LIST_NODE = `class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


`;

export const FIRST_SET: Record<string, string> = {
    "two-sum": `def twoSum(nums: list[int], target: int) -> list[int]:
    seen = {}
    for i, num in enumerate(nums):
        if target - num in seen:
            return [seen[target - num], i]
        seen[num] = i
    return []
`,
    "valid-brackets": `def isBalanced(s: str) -> bool:
    pairs = {")": "(", "]": "[", "}": "{"}
    opened = []
    for char in s:
        if char not in pairs:
            opened.append(char)
        elif not opened or opened.pop() != pairs[char]:
            return False
    return not opened
`,
    "reverse-linked-list": `${LIST_NODE}def reverseList(head: ListNode | None) -> ListNode | None:
    before = None
    while head:
        head.next, before, head = before, head, head.next
    return before
`,
    "longest-unique-substring": `def longestUnique(s: str) -> int:
    last = {}
    start = best = 0
    for i, char in enumerate(s):
        start = max(start, last.get(char, -1) + 1)
        last[char] = i
        best = max(best, i - start + 1)
    return best
`,
    "group-anagrams": `from collections import defaultdict


def groupAnagrams(words: list[str]) -> list[list[str]]:
    groups = defaultdict(list)
    for word in words:
        groups["".join(sorted(word))].append(word)
    return list(groups.values())
`,
    "search-rotated-array": `def search(nums: list[int], target: int) -> int:
    low, high = 0, len(nums) - 1
    while low <= high:
        middle = (low + high) // 2
        if nums[middle] == target:
            return middle
        if nums[low] <= nums[middle]:
            if nums[low] <= target < nums[middle]:
                high = middle - 1
            else:
                low = middle + 1
        elif nums[middle] < target <= nums[high]:
            low = middle + 1
        else:
            high = middle - 1
    return -1
`,
    "tree-level-order": `class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right


def levelOrder(root: TreeNode | None) -> list[list[int]]:
    levels = []
    level = [root] if root else []
    while level:
        levels.append([node.val for node in level])
        level = [child for node in level for child in (node.left, node.right) if child]
    return levels
`,
    "count-islands": `def countIslands(grid: list[list[int]]) -> int:
    rows, columns = len(grid), len(grid[0])
    seen = set()
    islands = 0
    for row in range(rows):
        for column in range(columns):
            if not grid[row][column] or (row, column) in seen:
                continue
            islands += 1
            seen.add((row, column))
            todo = [(row, column)]
            while todo:
                r, c = todo.pop()
                for place in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                    if place in seen or not (0 <= place[0] < rows and 0 <= place[1] < columns):
                        continue
                    if grid[place[0]][place[1]]:
                        seen.add(place)
                        todo.append(place)
    return islands
`,
    "course-schedule": `def canFinish(courses: int, pairs: list[list[int]]) -> bool:
    later = [[] for _ in range(courses)]
    missing = [0] * courses
    for course, first in pairs:
        later[first].append(course)
        missing[course] += 1
    ready = [course for course in range(courses) if not missing[course]]
    for done in ready:
        for course in later[done]:
            missing[course] -= 1
            if not missing[course]:
                ready.append(course)
    return len(ready) == courses
`,
    "coin-change": `def fewestCoins(coins: list[int], amount: int) -> int:
    fewest = [0] + [amount + 1] * amount
    for total in range(1, amount + 1):
        for coin in coins:
            if coin <= total:
                fewest[total] = min(fewest[total], fewest[total - coin] + 1)
    return fewest[amount] if fewest[amount] <= amount else -1
`,
    "merge-sorted-lists": `import heapq


${LIST_NODE}def mergeLists(lists: list[ListNode | None]) -> ListNode | None:
    heap = [(node.val, i, node) for i, node in enumerate(lists) if node]
    heapq.heapify(heap)
    start = end = ListNode()
    while heap:
        _, i, node = heapq.heappop(heap)
        end.next = node
        end = node
        if node.next:
            heapq.heappush(heap, (node.next.val, i, node.next))
    return start.next
`,
    "trapped-rain-water": `def trappedWater(heights: list[int]) -> int:
    left, right = 0, len(heights) - 1
    highest_left = highest_right = water = 0
    while left < right:
        if heights[left] < heights[right]:
            highest_left = max(highest_left, heights[left])
            water += highest_left - heights[left]
            left += 1
        else:
            highest_right = max(highest_right, heights[right])
            water += highest_right - heights[right]
            right -= 1
    return water
`,
};
