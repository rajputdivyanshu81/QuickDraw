export const GREEDY_AND_INTERVALS: Record<string, string> = {
    "maximum-subarray": `function maxSubarray(nums: number[]): number {
    let best = -Infinity;
    let sum = 0;
    let lowest = 0;
    for (const num of nums) {
        sum += num;
        best = Math.max(best, sum - lowest);
        lowest = Math.min(lowest, sum);
    }
    return best;
}
`,
    "jump-game": `function canReachEnd(nums: number[]): boolean {
    let goal = nums.length - 1;
    for (let i = nums.length - 2; i >= 0; i--) {
        if (i + nums[i] >= goal) goal = i;
    }
    return goal === 0;
}
`,
    "jump-game-two": `function fewestJumps(nums: number[]): number {
    const fewest: number[] = [0];
    let from = 0;
    for (let i = 1; i < nums.length; i++) {
        while (from + nums[from] < i) from++;
        fewest.push(fewest[from] + 1);
    }
    return fewest[nums.length - 1];
}
`,
    "gas-station": `function startStation(gas: number[], cost: number[]): number {
    let total = 0;
    let lowest = 0;
    let start = 0;
    for (let i = 0; i < gas.length; i++) {
        total += gas[i] - cost[i];
        if (total < lowest) {
            lowest = total;
            start = i + 1;
        }
    }
    return total < 0 ? -1 : start % gas.length;
}
`,
    "hand-of-straights": `function canGroup(hand: number[], size: number): boolean {
    if (hand.length % size !== 0) return false;
    const counts = new Map<number, number>();
    for (const card of hand) counts.set(card, (counts.get(card) ?? 0) + 1);
    const started: number[] = [];
    let open = 0;
    let before = -1;
    for (const card of [...counts.keys()].sort((a, b) => a - b)) {
        const count = counts.get(card)!;
        if (open > 0 && card !== before + 1) return false;
        if (count < open) return false;
        started.push(count - open);
        open = count;
        if (started.length >= size) open -= started[started.length - size];
        before = card;
    }
    return open === 0;
}
`,
    "merge-triplets": `function canMakeTarget(triplets: number[][], target: number[]): boolean {
    let merged = [0, 0, 0];
    for (const triplet of triplets) {
        if (triplet.every((value, i) => value <= target[i])) {
            merged = merged.map((value, i) => Math.max(value, triplet[i]));
        }
    }
    return merged.every((value, i) => value === target[i]);
}
`,
    "partition-labels": `function partSizes(s: string): number[] {
    const parts: number[][] = [];
    for (const char of new Set(s)) {
        const first = s.indexOf(char);
        const last = s.lastIndexOf(char);
        const part = parts[parts.length - 1];
        if (part && first < part[1]) part[1] = Math.max(part[1], last);
        else parts.push([first, last]);
    }
    return parts.map(([first, last]) => last - first + 1);
}
`,
    "valid-parenthesis-string": `function canBalance(s: string): boolean {
    const neverShort = (chars: string[], closing: string): boolean => {
        let free = 0;
        for (const char of chars) {
            free += char === closing ? -1 : 1;
            if (free < 0) return false;
        }
        return true;
    };
    return neverShort([...s], ")") && neverShort([...s].reverse(), "(");
}
`,
    "insert-interval": `function insertInterval(intervals: number[][], added: number[]): number[][] {
    const answer: number[][] = [];
    let [start, end] = added;
    let placed = false;
    for (const [left, right] of intervals) {
        if (right < start) {
            answer.push([left, right]);
        } else if (left > end) {
            if (!placed) answer.push([start, end]);
            placed = true;
            answer.push([left, right]);
        } else {
            start = Math.min(start, left);
            end = Math.max(end, right);
        }
    }
    if (!placed) answer.push([start, end]);
    return answer;
}
`,
    "merge-intervals": `function mergeIntervals(intervals: number[][]): number[][] {
    const starts = intervals.map(([start]) => start).sort((a, b) => a - b);
    const ends = intervals.map(([, end]) => end).sort((a, b) => a - b);
    const merged: number[][] = [];
    let first = 0;
    for (let i = 0; i < starts.length; i++) {
        if (i === starts.length - 1 || starts[i + 1] > ends[i]) {
            merged.push([starts[first], ends[i]]);
            first = i + 1;
        }
    }
    return merged;
}
`,
    "non-overlapping-intervals": `function fewestRemovals(intervals: number[][]): number {
    const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
    let removed = 0;
    let last = sorted[0][1];
    for (const [start, end] of sorted.slice(1)) {
        if (start < last) {
            removed++;
            last = Math.min(last, end);
        } else {
            last = end;
        }
    }
    return removed;
}
`,
    "meeting-rooms": `function canAttendAll(intervals: number[][]): boolean {
    const starts = intervals.map(([start]) => start).sort((a, b) => a - b);
    const ends = intervals.map(([, end]) => end).sort((a, b) => a - b);
    return starts.every((start, i) => i === 0 || start >= ends[i - 1]);
}
`,
    "meeting-rooms-two": `function fewestRooms(intervals: number[][]): number {
    const starts = intervals.map(([start]) => start).sort((a, b) => a - b);
    const ends = intervals.map(([, end]) => end).sort((a, b) => a - b);
    let rooms = 0;
    let ended = 0;
    for (const start of starts) {
        if (start >= ends[ended]) ended++;
        else rooms++;
    }
    return rooms;
}
`,
    "minimum-interval-for-each-query": `function smallestIntervals(intervals: number[][], queries: number[]): number[] {
    const order = queries.map((_, i) => i).sort((a, b) => queries[a] - queries[b]);
    const next = Array.from({ length: order.length + 1 }, (_, i) => i);
    const find = (i: number): number => {
        while (next[i] !== i) {
            next[i] = next[next[i]];
            i = next[i];
        }
        return i;
    };
    const firstAtLeast = (value: number): number => {
        let low = 0;
        let high = order.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (queries[order[middle]] < value) low = middle + 1;
            else high = middle;
        }
        return low;
    };
    const answer: number[] = queries.map(() => -1);
    const bySize = [...intervals].sort((a, b) => a[1] - a[0] - (b[1] - b[0]));
    for (const [left, right] of bySize) {
        let i = find(firstAtLeast(left));
        while (i < order.length && queries[order[i]] <= right) {
            answer[order[i]] = right - left + 1;
            next[i] = i + 1;
            i = find(i);
        }
    }
    return answer;
}
`,
};
