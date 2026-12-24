const LIST_NODE = `class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


`;

export const LISTS_AND_MATH: Record<string, string> = {
    "merge-two-sorted-lists": `${LIST_NODE}class Solution:
    def mergeTwoLists(self, first: ListNode | None, second: ListNode | None) -> ListNode | None:
        start = end = ListNode()
        while first and second:
            if first.val <= second.val:
                end.next, first = first, first.next
            else:
                end.next, second = second, second.next
            end = end.next
        end.next = first or second
        return start.next
`,
    "reorder-list": `${LIST_NODE}class Solution:
    def reorderList(self, head: ListNode | None) -> None:
        nodes = []
        node = head
        while node:
            nodes.append(node)
            node = node.next
        left, right = 0, len(nodes) - 1
        while left < right:
            nodes[left].next = nodes[right]
            left += 1
            nodes[right].next = nodes[left]
            right -= 1
        nodes[left].next = None
`,
    "remove-nth-node-from-end-of-list": `${LIST_NODE}class Solution:
    def removeNthFromEnd(self, head: ListNode | None, n: int) -> ListNode | None:
        start = ListNode(0, head)
        ahead = behind = start
        for _ in range(n):
            ahead = ahead.next
        while ahead.next:
            ahead = ahead.next
            behind = behind.next
        behind.next = behind.next.next
        return start.next
`,
    "add-two-numbers": `${LIST_NODE}class Solution:
    def addTwoNumbers(self, first: ListNode | None, second: ListNode | None) -> ListNode | None:
        start = end = ListNode()
        carry = 0
        while first or second or carry:
            if first:
                carry += first.val
                first = first.next
            if second:
                carry += second.val
                second = second.next
            carry, digit = divmod(carry, 10)
            end.next = ListNode(digit)
            end = end.next
        return start.next
`,
    "find-the-duplicate-number": `class Solution:
    def findDuplicate(self, nums: list[int]) -> int:
        low, high = 1, len(nums) - 1
        while low < high:
            middle = (low + high) // 2
            if sum(num <= middle for num in nums) > middle:
                high = middle
            else:
                low = middle + 1
        return low
`,
    "least-recently-used-cache": `from collections import OrderedDict


class LRUCache:
    def __init__(self, capacity: int):
        self.capacity = capacity
        self.values = OrderedDict()

    def get(self, key: int) -> int:
        if key not in self.values:
            return -1
        self.values.move_to_end(key)
        return self.values[key]

    def put(self, key: int, value: int) -> None:
        self.values[key] = value
        self.values.move_to_end(key)
        if len(self.values) > self.capacity:
            self.values.popitem(last=False)
`,
    "reverse-nodes-in-k-group": `${LIST_NODE}class Solution:
    def reverseKGroup(self, head: ListNode | None, k: int) -> ListNode | None:
        start = ListNode(0, head)
        before = start
        while True:
            last = before
            for _ in range(k):
                last = last.next
                if not last:
                    return start.next
            first = before.next
            previous, node = last.next, first
            for _ in range(k):
                node.next, previous, node = previous, node, node.next
            before.next = last
            before = first
`,
    "rotate-image": `class Solution:
    def rotate(self, image: list[list[int]]) -> None:
        image.reverse()
        for row in range(len(image)):
            for column in range(row):
                image[row][column], image[column][row] = image[column][row], image[row][column]
`,
    "spiral-matrix": `class Solution:
    def spiralOrder(self, grid: list[list[int]]) -> list[int]:
        top, bottom = 0, len(grid) - 1
        left, right = 0, len(grid[0]) - 1
        values = []
        while top <= bottom and left <= right:
            values += grid[top][left:right + 1]
            top += 1
            for row in range(top, bottom + 1):
                values.append(grid[row][right])
            right -= 1
            if top <= bottom:
                for column in range(right, left - 1, -1):
                    values.append(grid[bottom][column])
                bottom -= 1
            if left <= right:
                for row in range(bottom, top - 1, -1):
                    values.append(grid[row][left])
                left += 1
        return values
`,
    "set-matrix-zeroes": `class Solution:
    def setZeroes(self, grid: list[list[int]]) -> None:
        rows = set()
        columns = set()
        for r, row in enumerate(grid):
            for c, value in enumerate(row):
                if value == 0:
                    rows.add(r)
                    columns.add(c)
        for r, row in enumerate(grid):
            for c in range(len(row)):
                if r in rows or c in columns:
                    row[c] = 0
`,
    "happy-number": `class Solution:
    def isHappy(self, n: int) -> bool:
        seen = set()
        while n != 1 and n not in seen:
            seen.add(n)
            n = sum(int(digit) ** 2 for digit in str(n))
        return n == 1
`,
    "plus-one": `class Solution:
    def plusOne(self, digits: list[int]) -> list[int]:
        for i in range(len(digits) - 1, -1, -1):
            if digits[i] < 9:
                digits[i] += 1
                return digits
            digits[i] = 0
        return [1] + digits
`,
    "power": `class Solution:
    def power(self, base: float, exponent: int) -> float:
        if exponent < 0:
            base = 1 / base
            exponent = -exponent
        result = 1.0
        while exponent:
            if exponent % 2:
                result *= base
            base *= base
            exponent //= 2
        return result
`,
    "multiply-strings": `class Solution:
    def multiply(self, first: str, second: str) -> str:
        if first == "0" or second == "0":
            return "0"
        sums = [0] * (len(first) + len(second))
        for i, a in enumerate(reversed(first)):
            for j, b in enumerate(reversed(second)):
                sums[i + j] += int(a) * int(b)
        for i in range(len(sums) - 1):
            sums[i + 1] += sums[i] // 10
            sums[i] %= 10
        if sums[-1] == 0:
            sums.pop()
        return "".join(str(digit) for digit in reversed(sums))
`,
    "detect-squares": `from collections import Counter


class DetectSquares:
    def __init__(self):
        self.points = Counter()

    def add(self, point: list[int]) -> None:
        self.points[tuple(point)] += 1

    def count(self, point: list[int]) -> int:
        x, y = point
        squares = 0
        for (other_x, other_y), copies in self.points.items():
            if other_x != x and abs(other_x - x) == abs(other_y - y):
                squares += copies * self.points.get((x, other_y), 0) * self.points.get((other_x, y), 0)
        return squares
`,
};
