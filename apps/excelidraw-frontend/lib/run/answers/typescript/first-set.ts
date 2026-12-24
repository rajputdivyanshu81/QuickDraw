/** One good solution for every problem in config/dsa-tests.ts. Only for tests: never import it in the site. */
const LIST_NODE = `class ListNode {
    val: number;
    next: ListNode | null;

    constructor(val = 0, next: ListNode | null = null) {
        this.val = val;
        this.next = next;
    }
}

`;

export const FIRST_SET: Record<string, string> = {
    "two-sum": `function twoSum(nums: number[], target: number): number[] {
    const seen = new Map<number, number>();
    for (let i = 0; i < nums.length; i++) {
        const other = seen.get(target - nums[i]);
        if (other !== undefined) return [other, i];
        seen.set(nums[i], i);
    }
    return [];
}
`,
    "valid-brackets": `function isBalanced(s: string): boolean {
    const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    const opened: string[] = [];
    for (const char of s) {
        if (!(char in pairs)) opened.push(char);
        else if (opened.pop() !== pairs[char]) return false;
    }
    return opened.length === 0;
}
`,
    "reverse-linked-list": `${LIST_NODE}function reverseList(head: ListNode | null): ListNode | null {
    let before: ListNode | null = null;
    while (head) {
        const next: ListNode | null = head.next;
        head.next = before;
        before = head;
        head = next;
    }
    return before;
}
`,
    "longest-unique-substring": `function longestUnique(s: string): number {
    const last = new Map<string, number>();
    let start = 0;
    let best = 0;
    for (let i = 0; i < s.length; i++) {
        start = Math.max(start, (last.get(s[i]) ?? -1) + 1);
        last.set(s[i], i);
        best = Math.max(best, i - start + 1);
    }
    return best;
}
`,
    "group-anagrams": `function groupAnagrams(words: string[]): string[][] {
    const groups = new Map<string, string[]>();
    for (const word of words) {
        const key = [...word].sort().join("");
        const group = groups.get(key);
        if (group) group.push(word);
        else groups.set(key, [word]);
    }
    return [...groups.values()];
}
`,
    "search-rotated-array": `function search(nums: number[], target: number): number {
    let low = 0;
    let high = nums.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        if (nums[middle] === target) return middle;
        if (nums[low] <= nums[middle]) {
            if (nums[low] <= target && target < nums[middle]) high = middle - 1;
            else low = middle + 1;
        } else if (nums[middle] < target && target <= nums[high]) low = middle + 1;
        else high = middle - 1;
    }
    return -1;
}
`,
    "tree-level-order": `class TreeNode {
    val: number;
    left: TreeNode | null;
    right: TreeNode | null;

    constructor(val = 0, left: TreeNode | null = null, right: TreeNode | null = null) {
        this.val = val;
        this.left = left;
        this.right = right;
    }
}

function levelOrder(root: TreeNode | null): number[][] {
    const levels: number[][] = [];
    let level = root ? [root] : [];
    while (level.length) {
        levels.push(level.map((node) => node.val));
        level = level.flatMap((node) => [node.left, node.right]).filter((node): node is TreeNode => node !== null);
    }
    return levels;
}
`,
    "count-islands": `function countIslands(grid: number[][]): number {
    const seen = grid.map((row) => row.map(() => false));
    let islands = 0;
    for (let row = 0; row < grid.length; row++) {
        for (let column = 0; column < grid[row].length; column++) {
            if (!grid[row][column] || seen[row][column]) continue;
            islands++;
            seen[row][column] = true;
            const todo = [[row, column]];
            while (todo.length) {
                const [r, c] = todo.pop()!;
                for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
                    if (!grid[y]?.[x] || seen[y][x]) continue;
                    seen[y][x] = true;
                    todo.push([y, x]);
                }
            }
        }
    }
    return islands;
}
`,
    "course-schedule": `function canFinish(courses: number, pairs: number[][]): boolean {
    const later: number[][] = Array.from({ length: courses }, () => []);
    const missing: number[] = new Array(courses).fill(0);
    for (const [course, first] of pairs) {
        later[first].push(course);
        missing[course]++;
    }
    const ready = missing.flatMap((count, course) => (count === 0 ? [course] : []));
    for (const done of ready) {
        for (const course of later[done]) {
            if (--missing[course] === 0) ready.push(course);
        }
    }
    return ready.length === courses;
}
`,
    "coin-change": `function fewestCoins(coins: number[], amount: number): number {
    const fewest: number[] = new Array(amount + 1).fill(amount + 1);
    fewest[0] = 0;
    for (let total = 1; total <= amount; total++) {
        for (const coin of coins) {
            if (coin <= total) fewest[total] = Math.min(fewest[total], fewest[total - coin] + 1);
        }
    }
    return fewest[amount] <= amount ? fewest[amount] : -1;
}
`,
    "merge-sorted-lists": `${LIST_NODE}function mergeTwo(a: ListNode | null, b: ListNode | null): ListNode | null {
    const start = new ListNode();
    let end = start;
    while (a && b) {
        if (a.val <= b.val) {
            end.next = a;
            a = a.next;
        } else {
            end.next = b;
            b = b.next;
        }
        end = end.next;
    }
    end.next = a ?? b;
    return start.next;
}

function mergeLists(lists: (ListNode | null)[]): ListNode | null {
    while (lists.length > 1) {
        const merged: (ListNode | null)[] = [];
        for (let i = 0; i < lists.length; i += 2) merged.push(mergeTwo(lists[i], lists[i + 1] ?? null));
        lists = merged;
    }
    return lists[0] ?? null;
}
`,
    "trapped-rain-water": `function trappedWater(heights: number[]): number {
    let left = 0;
    let right = heights.length - 1;
    let highestLeft = 0;
    let highestRight = 0;
    let water = 0;
    while (left < right) {
        if (heights[left] < heights[right]) {
            highestLeft = Math.max(highestLeft, heights[left]);
            water += highestLeft - heights[left];
            left++;
        } else {
            highestRight = Math.max(highestRight, heights[right]);
            water += highestRight - heights[right];
            right--;
        }
    }
    return water;
}
`,
};
