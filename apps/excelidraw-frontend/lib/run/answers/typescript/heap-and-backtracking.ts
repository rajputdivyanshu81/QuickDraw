const HEAP = `class Heap {
    private items: number[] = [];

    get size(): number {
        return this.items.length;
    }

    peek(): number {
        return this.items[0];
    }

    push(item: number): void {
        let i = this.items.length;
        this.items.push(item);
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (this.items[parent] <= item) break;
            this.items[i] = this.items[parent];
            i = parent;
        }
        this.items[i] = item;
    }

    pop(): number {
        const smallest = this.items[0];
        const last = this.items.pop()!;
        const size = this.items.length;
        if (size === 0) return smallest;
        let i = 0;
        while (2 * i + 1 < size) {
            let child = 2 * i + 1;
            if (child + 1 < size && this.items[child + 1] < this.items[child]) child++;
            if (this.items[child] >= last) break;
            this.items[i] = this.items[child];
            i = child;
        }
        this.items[i] = last;
        return smallest;
    }
}

`;

export const HEAP_AND_BACKTRACKING: Record<string, string> = {
    "kth-largest-element-in-a-stream": `${HEAP}class KthLargest {
    private k: number;
    private largest = new Heap();

    constructor(k: number, nums: number[]) {
        this.k = k;
        for (const num of nums) this.add(num);
    }

    add(value: number): number {
        this.largest.push(value);
        if (this.largest.size > this.k) this.largest.pop();
        return this.largest.peek();
    }
}
`,
    "last-stone-weight": `${HEAP}function lastStoneWeight(stones: number[]): number {
    const heap = new Heap();
    for (const stone of stones) heap.push(-stone);
    while (heap.size > 1) {
        const first = heap.pop();
        const second = heap.pop();
        if (first !== second) heap.push(first - second);
    }
    return heap.size === 0 ? 0 : Math.abs(heap.peek());
}
`,
    "k-closest-points-to-origin": `function kClosest(points: number[][], k: number): number[][] {
    const distance = ([x, y]: number[]) => x * x + y * y;
    return [...points].sort((a, b) => distance(a) - distance(b)).slice(0, k);
}
`,
    "kth-largest-element-in-an-array": `function findKthLargest(nums: number[], k: number): number {
    let rest = nums;
    while (true) {
        const pivot = rest[Math.floor(Math.random() * rest.length)];
        const larger = rest.filter((num) => num > pivot);
        const smaller = rest.filter((num) => num < pivot);
        const equal = rest.length - larger.length - smaller.length;
        if (k <= larger.length) {
            rest = larger;
        } else if (k <= larger.length + equal) {
            return pivot;
        } else {
            k -= larger.length + equal;
            rest = smaller;
        }
    }
}
`,
    "task-scheduler": `function leastSlots(tasks: string[], pause: number): number {
    const counts = new Map<string, number>();
    for (const task of tasks) counts.set(task, (counts.get(task) ?? 0) + 1);
    let left = [...counts.values()];
    let slots = 0;
    while (left.length > 0) {
        left.sort((a, b) => b - a);
        const done = Math.min(left.length, pause + 1);
        for (let i = 0; i < done; i++) left[i]--;
        left = left.filter((count) => count > 0);
        slots += left.length > 0 ? pause + 1 : done;
    }
    return slots;
}
`,
    "design-twitter": `class Twitter {
    private time = 0;
    private tweets = new Map<number, { time: number; tweet: number }[]>();
    private following = new Map<number, Set<number>>();

    postTweet(user: number, tweet: number): void {
        if (!this.tweets.has(user)) this.tweets.set(user, []);
        this.tweets.get(user)!.push({ time: this.time++, tweet });
    }

    getNewsFeed(user: number): number[] {
        return [user, ...(this.following.get(user) ?? [])]
            .flatMap((one) => (this.tweets.get(one) ?? []).slice(-10))
            .sort((a, b) => b.time - a.time)
            .slice(0, 10)
            .map(({ tweet }) => tweet);
    }

    follow(user: number, other: number): void {
        if (!this.following.has(user)) this.following.set(user, new Set());
        this.following.get(user)!.add(other);
    }

    unfollow(user: number, other: number): void {
        this.following.get(user)?.delete(other);
    }
}
`,
    "find-median-from-data-stream": `${HEAP}class MedianFinder {
    private lower = new Heap();
    private upper = new Heap();

    addNum(num: number): void {
        this.lower.push(-num);
        this.upper.push(-this.lower.pop());
        if (this.upper.size > this.lower.size) this.lower.push(-this.upper.pop());
    }

    findMedian(): number {
        if (this.lower.size > this.upper.size) return 0 - this.lower.peek();
        return (this.upper.peek() - this.lower.peek()) / 2;
    }
}
`,
    "subsets": `function subsets(nums: number[]): number[][] {
    let found: number[][] = [[]];
    for (const num of nums) {
        found = [...found, ...found.map((group) => [...group, num])];
    }
    return found;
}
`,
    "combination-sum": `function combinationSum(nums: number[], target: number): number[][] {
    const sums: number[][][] = Array.from({ length: target + 1 }, () => []);
    sums[0].push([]);
    for (const num of nums) {
        for (let sum = num; sum <= target; sum++) {
            for (const smaller of sums[sum - num]) sums[sum].push([...smaller, num]);
        }
    }
    return sums[target];
}
`,
    "permutations": `function permute(nums: number[]): number[][] {
    const found: number[][] = [];
    const order = [...nums];
    const place = (at: number): void => {
        if (at === order.length) {
            found.push([...order]);
            return;
        }
        for (let i = at; i < order.length; i++) {
            [order[at], order[i]] = [order[i], order[at]];
            place(at + 1);
            [order[at], order[i]] = [order[i], order[at]];
        }
    };
    place(0);
    return found;
}
`,
    "subsets-ii": `function subsetsWithDup(nums: number[]): number[][] {
    const counts = new Map<number, number>();
    for (const num of nums) counts.set(num, (counts.get(num) ?? 0) + 1);
    let found: number[][] = [[]];
    for (const [num, count] of counts) {
        found = found.flatMap((group) =>
            Array.from({ length: count + 1 }, (_, times) => [...group, ...new Array<number>(times).fill(num)]),
        );
    }
    return found;
}
`,
    "combination-sum-ii": `function combinationSum(nums: number[], target: number): number[][] {
    const counts = new Map<number, number>();
    for (const num of nums) counts.set(num, (counts.get(num) ?? 0) + 1);
    const values = [...counts.keys()].sort((a, b) => b - a);
    const found: number[][] = [];
    const choose = (at: number, left: number, picked: number[]): void => {
        if (left === 0) {
            found.push(picked);
            return;
        }
        if (at === values.length) return;
        const value = values[at];
        const most = Math.min(counts.get(value)!, Math.floor(left / value));
        for (let times = 0; times <= most; times++) {
            choose(at + 1, left - times * value, [...picked, ...new Array<number>(times).fill(value)]);
        }
    };
    choose(0, target, []);
    return found;
}
`,
    "word-search": `function exist(board: string[], word: string): boolean {
    const cells = board.map((row) => row.split(""));
    const find = (row: number, column: number, i: number): boolean => {
        if (cells[row]?.[column] !== word[i]) return false;
        if (i === word.length - 1) return true;
        cells[row][column] = "";
        const found =
            find(row + 1, column, i + 1) ||
            find(row - 1, column, i + 1) ||
            find(row, column + 1, i + 1) ||
            find(row, column - 1, i + 1);
        cells[row][column] = word[i];
        return found;
    };
    return cells.some((row, r) => row.some((_, c) => find(r, c, 0)));
}
`,
    "palindrome-partitioning": `function partition(s: string): string[][] {
    const isPalindrome = (start: number, end: number): boolean => {
        while (start < end) {
            if (s[start++] !== s[end--]) return false;
        }
        return true;
    };
    const ways: string[][][] = [[[]]];
    for (let end = 1; end <= s.length; end++) {
        ways.push([]);
        for (let start = 0; start < end; start++) {
            if (!isPalindrome(start, end - 1)) continue;
            const piece = s.slice(start, end);
            for (const way of ways[start]) ways[end].push([...way, piece]);
        }
    }
    return ways[s.length];
}
`,
    "letter-combinations-of-a-phone-number": `function letterCombinations(digits: string): string[] {
    const keys = ["", "", "abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz"];
    const found: string[] = [];
    const write = (text: string): void => {
        if (text.length === digits.length) {
            found.push(text);
            return;
        }
        for (const letter of keys[Number(digits[text.length])]) write(text + letter);
    };
    if (digits.length > 0) write("");
    return found;
}
`,
    "n-queens": `function solveNQueens(n: number): string[][] {
    const boards: string[][] = [];
    const all = (1 << n) - 1;
    const place = (board: string[], columns: number, left: number, right: number): void => {
        if (board.length === n) {
            boards.push(board);
            return;
        }
        for (let column = 0; column < n; column++) {
            const bit = 1 << column;
            if ((columns | left | right) & bit) continue;
            const row = ".".repeat(column) + "Q" + ".".repeat(n - column - 1);
            place([...board, row], columns | bit, ((left | bit) << 1) & all, (right | bit) >> 1);
        }
    };
    place([], 0, 0, 0);
    return boards;
}
`,
};
