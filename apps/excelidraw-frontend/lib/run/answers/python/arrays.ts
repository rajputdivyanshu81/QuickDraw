export const ARRAYS: Record<string, string> = {
    "contains-duplicate": `class Solution:
    def hasDuplicate(self, nums: list[int]) -> bool:
        return len(set(nums)) < len(nums)
`,
    "valid-anagram": `from collections import Counter


class Solution:
    def isAnagram(self, first: str, second: str) -> bool:
        return Counter(first) == Counter(second)
`,
    "top-frequent-elements": `from collections import Counter


class Solution:
    def topFrequent(self, nums: list[int], count: int) -> list[int]:
        return [num for num, _ in Counter(nums).most_common(count)]
`,
    "product-except-self": `class Solution:
    def productExceptSelf(self, nums: list[int]) -> list[int]:
        products = [1] * len(nums)
        before = after = 1
        for i in range(len(nums)):
            products[i] *= before
            before *= nums[i]
            products[-1 - i] *= after
            after *= nums[-1 - i]
        return products
`,
    "valid-sudoku": `class Solution:
    def isValidSudoku(self, board: list[str]) -> bool:
        seen = set()
        for r, row in enumerate(board):
            for c, digit in enumerate(row):
                if digit == ".":
                    continue
                places = {("row", r, digit), ("column", c, digit), ("box", r // 3, c // 3, digit)}
                if places & seen:
                    return False
                seen |= places
        return True
`,
    "encode-decode-strings": `class Solution:
    def encode(self, texts: list[str]) -> str:
        return "".join(f"{len(text)}#{text}" for text in texts)

    def decode(self, encoded: str) -> list[str]:
        texts = []
        i = 0
        while i < len(encoded):
            mark = encoded.index("#", i)
            end = mark + 1 + int(encoded[i:mark])
            texts.append(encoded[mark + 1:end])
            i = end
        return texts
`,
    "longest-consecutive-sequence": `class Solution:
    def longestConsecutive(self, nums: list[int]) -> int:
        values = set(nums)
        best = 0
        for start in values:
            if start - 1 in values:
                continue
            end = start + 1
            while end in values:
                end += 1
            best = max(best, end - start)
        return best
`,
    "valid-palindrome": `class Solution:
    def isPalindrome(self, text: str) -> bool:
        kept = [char.lower() for char in text if char.isalnum()]
        return kept == kept[::-1]
`,
    "two-sum-sorted": `class Solution:
    def twoSumSorted(self, nums: list[int], target: int) -> list[int]:
        left, right = 0, len(nums) - 1
        while left < right:
            total = nums[left] + nums[right]
            if total == target:
                return [left + 1, right + 1]
            if total < target:
                left += 1
            else:
                right -= 1
        return []
`,
    "three-sum": `class Solution:
    def threeSum(self, nums: list[int]) -> list[list[int]]:
        nums = sorted(nums)
        groups = []
        for i, num in enumerate(nums):
            if num > 0:
                break
            if i and num == nums[i - 1]:
                continue
            left, right = i + 1, len(nums) - 1
            while left < right:
                total = num + nums[left] + nums[right]
                if total < 0:
                    left += 1
                elif total > 0:
                    right -= 1
                else:
                    groups.append([num, nums[left], nums[right]])
                    left += 1
                    while left < right and nums[left] == nums[left - 1]:
                        left += 1
        return groups
`,
    "container-with-most-water": `class Solution:
    def mostWater(self, heights: list[int]) -> int:
        left, right = 0, len(heights) - 1
        best = 0
        while left < right:
            best = max(best, (right - left) * min(heights[left], heights[right]))
            if heights[left] < heights[right]:
                left += 1
            else:
                right -= 1
        return best
`,
    "best-time-to-buy-and-sell-stock": `class Solution:
    def maxProfit(self, prices: list[int]) -> int:
        lowest = prices[0]
        best = 0
        for price in prices:
            lowest = min(lowest, price)
            best = max(best, price - lowest)
        return best
`,
    "longest-repeating-character-replacement": `from collections import Counter


class Solution:
    def longestAfterChanges(self, text: str, changes: int) -> int:
        counts = Counter()
        start = most = 0
        for i, letter in enumerate(text):
            counts[letter] += 1
            most = max(most, counts[letter])
            if i - start + 1 - most > changes:
                counts[text[start]] -= 1
                start += 1
        return len(text) - start
`,
    "permutation-in-string": `from collections import Counter


class Solution:
    def hasPermutation(self, word: str, text: str) -> bool:
        needed = Counter(word)
        window = Counter(text[:len(word)])
        for i in range(len(word), len(text)):
            if window == needed:
                return True
            window[text[i]] += 1
            window[text[i - len(word)]] -= 1
        return window == needed
`,
    "minimum-window-substring": `from collections import Counter


class Solution:
    def minWindow(self, text: str, letters: str) -> str:
        needed = Counter(letters)
        missing = len(letters)
        best = ""
        start = 0
        for end, char in enumerate(text, 1):
            if needed[char] > 0:
                missing -= 1
            needed[char] -= 1
            while missing == 0:
                if not best or end - start < len(best):
                    best = text[start:end]
                needed[text[start]] += 1
                if needed[text[start]] > 0:
                    missing += 1
                start += 1
        return best
`,
    "sliding-window-maximum": `from collections import deque


class Solution:
    def maxInWindows(self, nums: list[int], size: int) -> list[int]:
        largest = []
        waiting = deque()
        for i, num in enumerate(nums):
            while waiting and nums[waiting[-1]] <= num:
                waiting.pop()
            waiting.append(i)
            if waiting[0] <= i - size:
                waiting.popleft()
            if i >= size - 1:
                largest.append(nums[waiting[0]])
        return largest
`,
};
