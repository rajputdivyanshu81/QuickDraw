const TREE_NODE = `class TreeNode {
    val: number;
    left: TreeNode | null;
    right: TreeNode | null;

    constructor(val = 0, left: TreeNode | null = null, right: TreeNode | null = null) {
        this.val = val;
        this.left = left;
        this.right = right;
    }
}
`;

/** Every node comes after its parent */
const PARENTS_FIRST = `
function parentsFirst(root: TreeNode | null): TreeNode[] {
    const order = root ? [root] : [];
    for (const node of order) {
        if (node.left) order.push(node.left);
        if (node.right) order.push(node.right);
    }
    return order;
}
`;

export const TREES: Record<string, string> = {
    "invert-binary-tree": `${TREE_NODE}
function invertTree(root: TreeNode | null): TreeNode | null {
    const todo = [root];
    while (todo.length) {
        const node = todo.pop();
        if (!node) continue;
        [node.left, node.right] = [node.right, node.left];
        todo.push(node.left, node.right);
    }
    return root;
}
`,
    "maximum-depth-of-binary-tree": `${TREE_NODE}
function maxDepth(root: TreeNode | null): number {
    let depth = 0;
    let level = root ? [root] : [];
    while (level.length) {
        depth++;
        level = level.flatMap((node) => [node.left, node.right]).filter((node): node is TreeNode => node !== null);
    }
    return depth;
}
`,
    "diameter-of-binary-tree": `${TREE_NODE}${PARENTS_FIRST}
function diameter(root: TreeNode | null): number {
    const heights = new Map<TreeNode | null, number>([[null, 0]]);
    let longest = 0;
    for (const node of parentsFirst(root).reverse()) {
        const left = heights.get(node.left)!;
        const right = heights.get(node.right)!;
        longest = Math.max(longest, left + right);
        heights.set(node, 1 + Math.max(left, right));
    }
    return longest;
}
`,
    "balanced-binary-tree": `${TREE_NODE}${PARENTS_FIRST}
function isBalanced(root: TreeNode | null): boolean {
    const heights = new Map<TreeNode | null, number>([[null, 0]]);
    for (const node of parentsFirst(root).reverse()) {
        const left = heights.get(node.left)!;
        const right = heights.get(node.right)!;
        if (Math.abs(left - right) > 1) return false;
        heights.set(node, 1 + Math.max(left, right));
    }
    return true;
}
`,
    "same-tree": `${TREE_NODE}
function isSameTree(first: TreeNode | null, second: TreeNode | null): boolean {
    const pairs = [[first, second]];
    while (pairs.length) {
        const [a, b] = pairs.pop()!;
        if (!a && !b) continue;
        if (!a || !b || a.val !== b.val) return false;
        pairs.push([a.left, b.left], [a.right, b.right]);
    }
    return true;
}
`,
    "subtree-of-another-tree": `${TREE_NODE}
function isSame(a: TreeNode | null, b: TreeNode | null): boolean {
    if (!a || !b) return a === b;
    return a.val === b.val && isSame(a.left, b.left) && isSame(a.right, b.right);
}

function isSubtree(root: TreeNode | null, part: TreeNode | null): boolean {
    if (!root) return false;
    return isSame(root, part) || isSubtree(root.left, part) || isSubtree(root.right, part);
}
`,
    "lowest-common-ancestor-of-a-binary-search-tree": `${TREE_NODE}
function lowestCommonAncestor(root: TreeNode | null, first: number, second: number): number {
    if (first < root!.val && second < root!.val) return lowestCommonAncestor(root!.left, first, second);
    if (first > root!.val && second > root!.val) return lowestCommonAncestor(root!.right, first, second);
    return root!.val;
}
`,
    "binary-tree-right-side-view": `${TREE_NODE}
function rightSideView(root: TreeNode | null): number[] {
    const view: number[] = [];
    const visit = (node: TreeNode | null, depth: number) => {
        if (!node) return;
        if (depth === view.length) view.push(node.val);
        visit(node.right, depth + 1);
        visit(node.left, depth + 1);
    };
    visit(root, 0);
    return view;
}
`,
    "count-good-nodes-in-binary-tree": `${TREE_NODE}
function goodNodes(root: TreeNode | null): number {
    let good = 0;
    const todo: [TreeNode | null, number][] = [[root, -Infinity]];
    while (todo.length) {
        const [node, largest] = todo.pop()!;
        if (!node) continue;
        if (node.val >= largest) good++;
        const next = Math.max(largest, node.val);
        todo.push([node.left, next], [node.right, next]);
    }
    return good;
}
`,
    "validate-binary-search-tree": `${TREE_NODE}
function isValidBST(root: TreeNode | null): boolean {
    const waiting: TreeNode[] = [];
    let node = root;
    let last = -Infinity;
    while (node || waiting.length) {
        while (node) {
            waiting.push(node);
            node = node.left;
        }
        const next = waiting.pop()!;
        if (next.val <= last) return false;
        last = next.val;
        node = next.right;
    }
    return true;
}
`,
    "kth-smallest-element-in-a-bst": `${TREE_NODE}
function kthSmallest(root: TreeNode | null, k: number): number {
    const sorted: number[] = [];
    const visit = (node: TreeNode | null) => {
        if (!node || sorted.length >= k) return;
        visit(node.left);
        sorted.push(node.val);
        visit(node.right);
    };
    visit(root);
    return sorted[k - 1];
}
`,
    "construct-binary-tree-from-preorder-and-inorder-traversal": `${TREE_NODE}
function buildTree(preorder: number[], inorder: number[]): TreeNode | null {
    if (!preorder.length) return null;
    const root = new TreeNode(preorder[0]);
    const open = [root];
    let at = 0;
    for (const val of preorder.slice(1)) {
        const node = new TreeNode(val);
        let parent = open[open.length - 1];
        if (parent.val !== inorder[at]) {
            parent.left = node;
        } else {
            while (open.length && open[open.length - 1].val === inorder[at]) {
                parent = open.pop()!;
                at++;
            }
            parent.right = node;
        }
        open.push(node);
    }
    return root;
}
`,
    "binary-tree-maximum-path-sum": `${TREE_NODE}${PARENTS_FIRST}
function maxPathSum(root: TreeNode | null): number {
    const down = new Map<TreeNode | null, number>([[null, 0]]);
    let best = -Infinity;
    for (const node of parentsFirst(root).reverse()) {
        const left = Math.max(0, down.get(node.left)!);
        const right = Math.max(0, down.get(node.right)!);
        best = Math.max(best, node.val + left + right);
        down.set(node, node.val + Math.max(left, right));
    }
    return best;
}
`,
    "serialize-and-deserialize-binary-tree": `${TREE_NODE}
function serialize(root: TreeNode | null): string {
    const all = [root];
    for (const node of all) {
        if (node) all.push(node.left, node.right);
    }
    return JSON.stringify(all.map((node) => (node ? node.val : null)));
}

function deserialize(text: string): TreeNode | null {
    const all = (JSON.parse(text) as (number | null)[]).map((val) => (val === null ? null : new TreeNode(val)));
    let next = 1;
    for (const node of all) {
        if (!node) continue;
        node.left = all[next++];
        node.right = all[next++];
    }
    return all[0];
}
`,
    "implement-trie-prefix-tree": `class Letter {
    next = new Map<string, Letter>();
    isEnd = false;
}

class PrefixTree {
    private root = new Letter();

    insert(word: string): void {
        let node = this.root;
        for (const letter of word) {
            if (!node.next.has(letter)) node.next.set(letter, new Letter());
            node = node.next.get(letter)!;
        }
        node.isEnd = true;
    }

    search(word: string): boolean {
        return this.find(word)?.isEnd ?? false;
    }

    startsWith(prefix: string): boolean {
        return this.find(prefix) !== undefined;
    }

    private find(text: string): Letter | undefined {
        let node: Letter | undefined = this.root;
        for (const letter of text) node = node?.next.get(letter);
        return node;
    }
}
`,
    "design-add-and-search-words-data-structure": `class Letter {
    next = new Map<string, Letter>();
    isEnd = false;
}

class WordDictionary {
    private root = new Letter();

    addWord(word: string): void {
        let node = this.root;
        for (const letter of word) {
            if (!node.next.has(letter)) node.next.set(letter, new Letter());
            node = node.next.get(letter)!;
        }
        node.isEnd = true;
    }

    search(pattern: string): boolean {
        let places = [this.root];
        for (const letter of pattern) {
            places = places.flatMap((node) => {
                if (letter === ".") return [...node.next.values()];
                const next = node.next.get(letter);
                return next ? [next] : [];
            });
        }
        return places.some((node) => node.isEnd);
    }
}
`,
    "word-search-ii": `function findWords(board: string[], words: string[]): string[] {
    const wanted = new Set(words);
    const starts = new Set(words.flatMap((word) => [...word].map((_, i) => word.slice(0, i + 1))));
    const used = board.map((row) => [...row].map(() => false));
    const found = new Set<string>();

    const visit = (row: number, column: number, before: string) => {
        const letter = board[row]?.[column];
        if (!letter || used[row][column]) return;
        const text = before + letter;
        if (!starts.has(text)) return;
        if (wanted.has(text)) found.add(text);
        used[row][column] = true;
        visit(row - 1, column, text);
        visit(row + 1, column, text);
        visit(row, column - 1, text);
        visit(row, column + 1, text);
        used[row][column] = false;
    };

    for (let row = 0; row < board.length; row++) {
        for (let column = 0; column < board[row].length; column++) visit(row, column, "");
    }
    return [...found];
}
`,
};
