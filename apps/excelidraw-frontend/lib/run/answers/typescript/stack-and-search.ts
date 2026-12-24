export const STACK_AND_SEARCH: Record<string, string> = {
    "min-stack": `class MinStack {
    private items: number[] = [];
    private smallest: number[] = [];

    push(value: number): void {
        this.items.push(value);
        if (!this.smallest.length || value <= this.getMin()) this.smallest.push(value);
    }

    pop(): void {
        if (this.items.pop() === this.getMin()) this.smallest.pop();
    }

    top(): number {
        return this.items[this.items.length - 1];
    }

    getMin(): number {
        return this.smallest[this.smallest.length - 1];
    }
}
`,
    "evaluate-reverse-polish-notation": `function evaluate(tokens: string[]): number {
    const calculate: Record<string, (left: number, right: number) => number> = {
        "+": (left, right) => left + right,
        "-": (left, right) => left - right,
        "*": (left, right) => left * right,
        "/": (left, right) => Math.trunc(left / right),
    };
    const values: number[] = [];
    for (const token of tokens) {
        if (token in calculate) {
            const right = values.pop()!;
            const left = values.pop()!;
            values.push(calculate[token](left, right));
        } else {
            values.push(Number(token));
        }
    }
    return values[0];
}
`,
    "generate-parentheses": `function generateParentheses(pairs: number): string[] {
    const all: string[][] = [[""]];
    for (let count = 1; count <= pairs; count++) {
        const texts: string[] = [];
        for (let inside = 0; inside < count; inside++) {
            for (const inner of all[inside]) {
                for (const rest of all[count - 1 - inside]) texts.push("(" + inner + ")" + rest);
            }
        }
        all.push(texts);
    }
    return all[pairs];
}
`,
    "daily-temperatures": `function daysUntilWarmer(temperatures: number[]): number[] {
    const days: number[] = new Array(temperatures.length).fill(0);
    for (let day = temperatures.length - 2; day >= 0; day--) {
        let later = day + 1;
        while (temperatures[later] <= temperatures[day] && days[later] > 0) later += days[later];
        if (temperatures[later] > temperatures[day]) days[day] = later - day;
    }
    return days;
}
`,
    "car-fleet": `function countFleets(target: number, positions: number[], speeds: number[]): number {
    const speedAt: number[] = new Array(target).fill(0);
    positions.forEach((position, i) => {
        speedAt[position] = speeds[i];
    });
    let fleets = 0;
    let slowest = 0;
    for (let position = target - 1; position >= 0; position--) {
        if (!speedAt[position]) continue;
        const hours = (target - position) / speedAt[position];
        if (hours > slowest) {
            slowest = hours;
            fleets++;
        }
    }
    return fleets;
}
`,
    "largest-rectangle-in-histogram": `function largestRectangle(heights: number[]): number {
    const count = heights.length;
    const left: number[] = new Array(count);
    const right: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
        let lower = i - 1;
        while (lower >= 0 && heights[lower] >= heights[i]) lower = left[lower];
        left[i] = lower;
    }
    for (let i = count - 1; i >= 0; i--) {
        let lower = i + 1;
        while (lower < count && heights[lower] >= heights[i]) lower = right[lower];
        right[i] = lower;
    }
    return Math.max(...heights.map((height, i) => height * (right[i] - left[i] - 1)));
}
`,
    "binary-search": `function search(nums: number[], target: number): number {
    let low = 0;
    let high = nums.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        if (nums[middle] === target) return middle;
        if (nums[middle] < target) low = middle + 1;
        else high = middle - 1;
    }
    return -1;
}
`,
    "search-matrix": `function searchMatrix(matrix: number[][], target: number): boolean {
    let row = 0;
    let column = matrix[0].length - 1;
    while (row < matrix.length && column >= 0) {
        if (matrix[row][column] === target) return true;
        if (matrix[row][column] < target) row++;
        else column--;
    }
    return false;
}
`,
    "koko-eating-bananas": `function lowestSpeed(piles: number[], hours: number): number {
    let tooSlow = 0;
    let enough = Math.max(...piles);
    while (enough - tooSlow > 1) {
        const speed = Math.floor((tooSlow + enough) / 2);
        const needed = piles.reduce((sum, pile) => sum + Math.ceil(pile / speed), 0);
        if (needed <= hours) enough = speed;
        else tooSlow = speed;
    }
    return enough;
}
`,
    "find-minimum-in-rotated-sorted-array": `function findMinimum(nums: number[]): number {
    let low = 0;
    let high = nums.length - 1;
    while (nums[low] > nums[high]) {
        const middle = (low + high) >> 1;
        if (nums[middle] >= nums[low]) low = middle + 1;
        else high = middle;
    }
    return nums[low];
}
`,
    "time-based-key-value-store": `class TimeMap {
    private saved = new Map<string, { value: string; time: number }[]>();

    set(key: string, value: string, time: number): void {
        const entries = this.saved.get(key);
        if (entries) entries.push({ value, time });
        else this.saved.set(key, [{ value, time }]);
    }

    get(key: string, time: number): string {
        const entries = this.saved.get(key) ?? [];
        let low = 0;
        let high = entries.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (entries[middle].time <= time) low = middle + 1;
            else high = middle;
        }
        return low > 0 ? entries[low - 1].value : "";
    }
}
`,
    "median-of-two-sorted-arrays": `function findMedian(first: number[], second: number[]): number {
    const smallest = (count: number): number => {
        let i = 0;
        let j = 0;
        while (i < first.length && j < second.length && count > 1) {
            const half = count >> 1;
            const nextI = Math.min(i + half, first.length);
            const nextJ = Math.min(j + half, second.length);
            if (first[nextI - 1] <= second[nextJ - 1]) {
                count -= nextI - i;
                i = nextI;
            } else {
                count -= nextJ - j;
                j = nextJ;
            }
        }
        if (i === first.length) return second[j + count - 1];
        if (j === second.length) return first[i + count - 1];
        return Math.min(first[i], second[j]);
    };
    const total = first.length + second.length;
    if (total % 2) return smallest((total + 1) / 2);
    return (smallest(total / 2) + smallest(total / 2 + 1)) / 2;
}
`,
    "single-number": `function singleNumber(nums: number[]): number {
    const open = new Set<number>();
    for (const num of nums) {
        if (!open.delete(num)) open.add(num);
    }
    return [...open][0];
}
`,
    "number-of-one-bits": `function countOnes(n: number): number {
    let ones = 0;
    for (; n > 0; n >>= 1) ones += n & 1;
    return ones;
}
`,
    "counting-bits": `function countBits(n: number): number[] {
    const counts = [0];
    for (let i = 1; i <= n; i++) counts.push(counts[i & (i - 1)] + 1);
    return counts;
}
`,
    "reverse-bits": `function reverseBits(n: number): number {
    n = ((n >>> 1) & 0x55555555) | ((n & 0x55555555) << 1);
    n = ((n >>> 2) & 0x33333333) | ((n & 0x33333333) << 2);
    n = ((n >>> 4) & 0x0f0f0f0f) | ((n & 0x0f0f0f0f) << 4);
    n = ((n >>> 8) & 0x00ff00ff) | ((n & 0x00ff00ff) << 8);
    return ((n >>> 16) | (n << 16)) >>> 0;
}
`,
    "missing-number": `function missingNumber(nums: number[]): number {
    return nums.reduce((missing, num, i) => missing ^ num ^ i, nums.length);
}
`,
    "sum-of-two-integers": `function getSum(first: number, second: number): number {
    while (second !== 0) {
        const carry = (first & second) << 1;
        first ^= second;
        second = carry;
    }
    return first;
}
`,
    "reverse-integer": `function reverseInteger(x: number): number {
    let rest = Math.abs(x);
    let result = 0;
    while (rest > 0) {
        result = result * 10 + (rest % 10);
        rest = Math.floor(rest / 10);
    }
    if (x < 0) result = -result;
    return result < -(2 ** 31) || result > 2 ** 31 - 1 ? 0 : result;
}
`,
};
