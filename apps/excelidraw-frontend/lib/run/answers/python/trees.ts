const TREE_NODE = `class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
`;

export const TREES: Record<string, string> = {
    "invert-binary-tree": `${TREE_NODE}

class Solution:
    def invertTree(self, root: TreeNode | None) -> TreeNode | None:
        if root:
            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)
        return root
`,
    "maximum-depth-of-binary-tree": `${TREE_NODE}

class Solution:
    def maxDepth(self, root: TreeNode | None) -> int:
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
`,
    "diameter-of-binary-tree": `${TREE_NODE}

class Solution:
    def diameter(self, root: TreeNode | None) -> int:
        longest = 0

        def height(node):
            nonlocal longest
            if not node:
                return 0
            left, right = height(node.left), height(node.right)
            longest = max(longest, left + right)
            return 1 + max(left, right)

        height(root)
        return longest
`,
    "balanced-binary-tree": `${TREE_NODE}

class Solution:
    def isBalanced(self, root: TreeNode | None) -> bool:
        def height(node):
            if not node:
                return 0
            left = height(node.left)
            right = height(node.right)
            if left < 0 or right < 0 or abs(left - right) > 1:
                return -1
            return 1 + max(left, right)

        return height(root) >= 0
`,
    "same-tree": `${TREE_NODE}

class Solution:
    def isSameTree(self, first: TreeNode | None, second: TreeNode | None) -> bool:
        if not first or not second:
            return first is second
        return (
            first.val == second.val
            and self.isSameTree(first.left, second.left)
            and self.isSameTree(first.right, second.right)
        )
`,
    "subtree-of-another-tree": `${TREE_NODE}

class Solution:
    def isSubtree(self, root: TreeNode | None, part: TreeNode | None) -> bool:
        def write(node, words):
            if not node:
                words.append("#")
                return words
            words.append(str(node.val))
            write(node.left, words)
            return write(node.right, words)

        return "," + ",".join(write(part, [])) + "," in "," + ",".join(write(root, [])) + ","
`,
    "lowest-common-ancestor-of-a-binary-search-tree": `${TREE_NODE}

class Solution:
    def lowestCommonAncestor(self, root: TreeNode | None, first: int, second: int) -> int:
        low, high = min(first, second), max(first, second)
        node = root
        while not low <= node.val <= high:
            node = node.left if node.val > high else node.right
        return node.val
`,
    "binary-tree-right-side-view": `${TREE_NODE}

class Solution:
    def rightSideView(self, root: TreeNode | None) -> list[int]:
        view = []
        level = [root] if root else []
        while level:
            view.append(level[-1].val)
            level = [child for node in level for child in (node.left, node.right) if child]
        return view
`,
    "count-good-nodes-in-binary-tree": `${TREE_NODE}

class Solution:
    def goodNodes(self, root: TreeNode | None) -> int:
        def count(node, largest):
            if not node:
                return 0
            largest = max(largest, node.val)
            return (node.val == largest) + count(node.left, largest) + count(node.right, largest)

        return count(root, root.val)
`,
    "validate-binary-search-tree": `${TREE_NODE}

class Solution:
    def isValidBST(self, root: TreeNode | None) -> bool:
        def fits(node, low, high):
            if not node:
                return True
            if not low < node.val < high:
                return False
            return fits(node.left, low, node.val) and fits(node.right, node.val, high)

        return fits(root, float("-inf"), float("inf"))
`,
    "kth-smallest-element-in-a-bst": `${TREE_NODE}

class Solution:
    def kthSmallest(self, root: TreeNode | None, k: int) -> int:
        waiting = []
        node = root
        while True:
            while node:
                waiting.append(node)
                node = node.left
            node = waiting.pop()
            k -= 1
            if k == 0:
                return node.val
            node = node.right
`,
    "construct-binary-tree-from-preorder-and-inorder-traversal": `${TREE_NODE}

class Solution:
    def buildTree(self, preorder: list[int], inorder: list[int]) -> TreeNode | None:
        position = {val: i for i, val in enumerate(inorder)}
        rest = iter(preorder)

        def build(start, end):
            if start == end:
                return None
            node = TreeNode(next(rest))
            middle = position[node.val]
            node.left = build(start, middle)
            node.right = build(middle + 1, end)
            return node

        return build(0, len(inorder))
`,
    "binary-tree-maximum-path-sum": `${TREE_NODE}

class Solution:
    def maxPathSum(self, root: TreeNode | None) -> int:
        best = root.val

        def down(node):
            nonlocal best
            if not node:
                return 0
            left = max(0, down(node.left))
            right = max(0, down(node.right))
            best = max(best, node.val + left + right)
            return node.val + max(left, right)

        down(root)
        return best
`,
    "serialize-and-deserialize-binary-tree": `${TREE_NODE}

class Solution:
    def serialize(self, root: TreeNode | None) -> str:
        words = []

        def write(node):
            if not node:
                words.append("#")
                return
            words.append(str(node.val))
            write(node.left)
            write(node.right)

        write(root)
        return " ".join(words)

    def deserialize(self, text: str) -> TreeNode | None:
        words = iter(text.split())

        def read():
            word = next(words)
            if word == "#":
                return None
            return TreeNode(int(word), read(), read())

        return read()
`,
    "implement-trie-prefix-tree": `class PrefixTree:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for letter in word:
            node = node.setdefault(letter, {})
        node["end"] = True

    def search(self, word: str) -> bool:
        node = self.find(word)
        return node is not None and "end" in node

    def startsWith(self, prefix: str) -> bool:
        return self.find(prefix) is not None

    def find(self, text):
        node = self.root
        for letter in text:
            node = node.get(letter)
            if node is None:
                return None
        return node
`,
    "design-add-and-search-words-data-structure": `class WordDictionary:
    def __init__(self):
        self.root = {}

    def addWord(self, word: str) -> None:
        node = self.root
        for letter in word:
            node = node.setdefault(letter, {})
        node["end"] = {}

    def search(self, pattern: str) -> bool:
        def fits(node, at):
            if at == len(pattern):
                return "end" in node
            if pattern[at] == ".":
                return any(fits(child, at + 1) for letter, child in node.items() if letter != "end")
            return pattern[at] in node and fits(node[pattern[at]], at + 1)

        return fits(self.root, 0)
`,
    "word-search-ii": `class Solution:
    def findWords(self, board: list[str], words: list[str]) -> list[str]:
        root = {}
        for word in words:
            node = root
            for letter in word:
                node = node.setdefault(letter, {})
            node["word"] = word

        grid = [list(row) for row in board]
        found = []

        def visit(row, column, parent):
            if not (0 <= row < len(grid) and 0 <= column < len(grid[0])):
                return
            letter = grid[row][column]
            node = parent.get(letter)
            if node is None:
                return
            if "word" in node:
                found.append(node.pop("word"))
            grid[row][column] = "#"
            visit(row - 1, column, node)
            visit(row + 1, column, node)
            visit(row, column - 1, node)
            visit(row, column + 1, node)
            grid[row][column] = letter
            if not node:
                del parent[letter]

        for row in range(len(grid)):
            for column in range(len(grid[0])):
                visit(row, column, root)
        return found
`,
};
