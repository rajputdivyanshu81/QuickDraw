const LIST_NODE = `class ListNode {
    val: number;
    next: ListNode | null;

    constructor(val = 0, next: ListNode | null = null) {
        this.val = val;
        this.next = next;
    }
}

`;

export const LISTS_AND_MATH: Record<string, string> = {
    "merge-two-sorted-lists": `${LIST_NODE}function mergeTwoLists(first: ListNode | null, second: ListNode | null): ListNode | null {
    if (!first) return second;
    if (!second) return first;
    if (first.val <= second.val) {
        first.next = mergeTwoLists(first.next, second);
        return first;
    }
    second.next = mergeTwoLists(first, second.next);
    return second;
}
`,
    "reorder-list": `${LIST_NODE}function reorderList(head: ListNode | null): void {
    if (!head) return;
    let middle = head;
    let fast: ListNode | null = head;
    while (fast?.next?.next) {
        middle = middle.next!;
        fast = fast.next.next;
    }

    let node = middle.next;
    middle.next = null;
    let back: ListNode | null = null;
    while (node) {
        const next: ListNode | null = node.next;
        node.next = back;
        back = node;
        node = next;
    }

    let front: ListNode | null = head;
    while (front && back) {
        const nextFront: ListNode | null = front.next;
        const nextBack: ListNode | null = back.next;
        front.next = back;
        back.next = nextFront;
        front = nextFront;
        back = nextBack;
    }
}
`,
    "remove-nth-node-from-end-of-list": `${LIST_NODE}function removeNthFromEnd(head: ListNode | null, n: number): ListNode | null {
    let length = 0;
    for (let node = head; node; node = node.next) length++;
    const start = new ListNode(0, head);
    let before = start;
    for (let i = 0; i < length - n; i++) before = before.next!;
    before.next = before.next!.next;
    return start.next;
}
`,
    "add-two-numbers": `${LIST_NODE}function addTwoNumbers(first: ListNode | null, second: ListNode | null, carry = 0): ListNode | null {
    if (!first && !second && !carry) return null;
    const sum = (first?.val ?? 0) + (second?.val ?? 0) + carry;
    const rest = addTwoNumbers(first?.next ?? null, second?.next ?? null, sum > 9 ? 1 : 0);
    return new ListNode(sum % 10, rest);
}
`,
    "find-the-duplicate-number": `function findDuplicate(nums: number[]): number {
    let slow = nums[0];
    let fast = nums[nums[0]];
    while (slow !== fast) {
        slow = nums[slow];
        fast = nums[nums[fast]];
    }
    slow = 0;
    while (slow !== fast) {
        slow = nums[slow];
        fast = nums[fast];
    }
    return slow;
}
`,
    "least-recently-used-cache": `class Entry {
    before: Entry = this;
    after: Entry = this;

    constructor(public key: number, public value: number) {}
}

class LRUCache {
    private entries = new Map<number, Entry>();
    private ends = new Entry(-1, -1);

    constructor(private capacity: number) {}

    get(key: number): number {
        const entry = this.entries.get(key);
        if (!entry) return -1;
        this.unlink(entry);
        this.makeNewest(entry);
        return entry.value;
    }

    put(key: number, value: number): void {
        const known = this.entries.get(key);
        if (known) {
            this.unlink(known);
        } else if (this.entries.size === this.capacity) {
            const oldest = this.ends.after;
            this.unlink(oldest);
            this.entries.delete(oldest.key);
        }
        const entry = new Entry(key, value);
        this.entries.set(key, entry);
        this.makeNewest(entry);
    }

    private unlink(entry: Entry): void {
        entry.before.after = entry.after;
        entry.after.before = entry.before;
    }

    private makeNewest(entry: Entry): void {
        entry.before = this.ends.before;
        entry.after = this.ends;
        entry.before.after = entry;
        this.ends.before = entry;
    }
}
`,
    "reverse-nodes-in-k-group": `${LIST_NODE}function reverseKGroup(head: ListNode | null, k: number): ListNode | null {
    const start = new ListNode(0, head);
    let end = start;
    let node = head;
    while (node) {
        const group: ListNode[] = [];
        while (node && group.length < k) {
            group.push(node);
            node = node.next;
        }
        if (group.length < k) break;
        while (group.length) {
            end.next = group.pop()!;
            end = end.next;
        }
        end.next = node;
    }
    return start.next;
}
`,
    "rotate-image": `function rotate(image: number[][]): void {
    const last = image.length - 1;
    for (let ring = 0; ring < last - ring; ring++) {
        for (let i = ring; i < last - ring; i++) {
            const corner = image[ring][i];
            image[ring][i] = image[last - i][ring];
            image[last - i][ring] = image[last - ring][last - i];
            image[last - ring][last - i] = image[i][last - ring];
            image[i][last - ring] = corner;
        }
    }
}
`,
    "spiral-matrix": `function spiralOrder(grid: number[][]): number[] {
    const turns = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const seen = grid.map((row) => row.map(() => false));
    const values: number[] = [];
    const total = grid.length * grid[0].length;
    let row = 0;
    let column = 0;
    let turn = 0;
    while (values.length < total) {
        values.push(grid[row][column]);
        seen[row][column] = true;
        const [down, right] = turns[turn];
        if (seen[row + down]?.[column + right] !== false) turn = (turn + 1) % 4;
        row += turns[turn][0];
        column += turns[turn][1];
    }
    return values;
}
`,
    "set-matrix-zeroes": `function setZeroes(grid: number[][]): void {
    const firstRowHasZero = grid[0].includes(0);
    const firstColumnHasZero = grid.some((row) => row[0] === 0);
    for (let row = 1; row < grid.length; row++) {
        for (let column = 1; column < grid[0].length; column++) {
            if (grid[row][column] === 0) grid[row][0] = grid[0][column] = 0;
        }
    }
    for (let row = 1; row < grid.length; row++) {
        for (let column = 1; column < grid[0].length; column++) {
            if (grid[row][0] === 0 || grid[0][column] === 0) grid[row][column] = 0;
        }
    }
    if (firstRowHasZero) grid[0].fill(0);
    if (firstColumnHasZero) {
        for (const row of grid) row[0] = 0;
    }
}
`,
    "happy-number": `function nextNumber(n: number): number {
    let sum = 0;
    for (; n > 0; n = Math.floor(n / 10)) sum += (n % 10) ** 2;
    return sum;
}

function isHappy(n: number): boolean {
    let slow = n;
    let fast = nextNumber(n);
    while (fast !== 1 && slow !== fast) {
        slow = nextNumber(slow);
        fast = nextNumber(nextNumber(fast));
    }
    return fast === 1;
}
`,
    "plus-one": `function plusOne(digits: number[]): number[] {
    const sum: number[] = [];
    let carry = 1;
    for (let i = digits.length - 1; i >= 0; i--) {
        const value = digits[i] + carry;
        sum.push(value % 10);
        carry = value > 9 ? 1 : 0;
    }
    if (carry) sum.push(1);
    return sum.reverse();
}
`,
    "power": `function power(base: number, exponent: number): number {
    if (exponent === 0) return 1;
    if (exponent < 0) return 1 / power(base, -exponent);
    const half = power(base, Math.floor(exponent / 2));
    return exponent % 2 ? half * half * base : half * half;
}
`,
    "multiply-strings": `function multiply(first: string, second: string): string {
    const digits: number[] = new Array(first.length + second.length).fill(0);
    for (let i = first.length - 1; i >= 0; i--) {
        for (let j = second.length - 1; j >= 0; j--) {
            const sum = Number(first[i]) * Number(second[j]) + digits[i + j + 1];
            digits[i + j + 1] = sum % 10;
            digits[i + j] += Math.floor(sum / 10);
        }
    }
    const start = digits.findIndex((digit) => digit !== 0);
    return start === -1 ? "0" : digits.slice(start).join("");
}
`,
    "detect-squares": `class DetectSquares {
    private columns = new Map<number, Map<number, number>>();

    add(point: number[]): void {
        const [x, y] = point;
        const column = this.columns.get(x) ?? new Map<number, number>();
        column.set(y, (column.get(y) ?? 0) + 1);
        this.columns.set(x, column);
    }

    count(point: number[]): number {
        const [x, y] = point;
        let squares = 0;
        for (const [otherY, copies] of this.columns.get(x) ?? []) {
            const side = Math.abs(otherY - y);
            if (side === 0) continue;
            for (const otherX of [x - side, x + side]) {
                const column = this.columns.get(otherX);
                squares += copies * (column?.get(y) ?? 0) * (column?.get(otherY) ?? 0);
            }
        }
        return squares;
    }
}
`,
};
