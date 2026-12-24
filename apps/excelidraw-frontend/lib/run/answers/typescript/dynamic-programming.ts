export const DYNAMIC_PROGRAMMING: Record<string, string> = {
    "climbing-stairs": `function climbStairs(steps: number): number {
    const ways = [1, 1];
    for (let step = 2; step <= steps; step++) ways.push(ways[step - 1] + ways[step - 2]);
    return ways[steps];
}
`,
    "min-cost-climbing-stairs": `function minCost(costs: number[]): number {
    const total = [...costs, 0, 0];
    for (let i = costs.length - 1; i >= 0; i--) total[i] += Math.min(total[i + 1], total[i + 2]);
    return Math.min(total[0], total[1]);
}
`,
    "house-robber": `function rob(money: number[]): number {
    const best: number[] = new Array(money.length + 2).fill(0);
    for (let i = money.length - 1; i >= 0; i--) best[i] = Math.max(best[i + 1], money[i] + best[i + 2]);
    return best[0];
}
`,
    "house-robber-ii": `function robCircle(money: number[]): number {
    const robRow = (from: number, to: number) => {
        let robbed = 0;
        let skipped = 0;
        for (let i = from; i < to; i++) {
            const next = skipped + money[i];
            skipped = Math.max(skipped, robbed);
            robbed = next;
        }
        return Math.max(robbed, skipped);
    };
    return Math.max(money[0] + robRow(2, money.length - 1), robRow(1, money.length));
}
`,
    "longest-palindromic-substring": `function longestPalindrome(text: string): string {
    const size = text.length;
    const same = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    let best = "";
    for (let start = size - 1; start >= 0; start--) {
        for (let end = start; end < size; end++) {
            if (text[start] !== text[end] || (end - start > 1 && !same[start + 1][end - 1])) continue;
            same[start][end] = true;
            if (end - start + 1 >= best.length) best = text.slice(start, end + 1);
        }
    }
    return best;
}
`,
    "palindromic-substrings": `function countPalindromes(text: string): number {
    let count = 0;
    for (let middle = 0; middle < text.length; middle++) {
        for (const start of [middle, middle + 1]) {
            let left = middle;
            let right = start;
            while (left >= 0 && right < text.length && text[left] === text[right]) {
                count++;
                left--;
                right++;
            }
        }
    }
    return count;
}
`,
    "decode-ways": `function countMessages(digits: string): number {
    const known = new Map<number, number>([[digits.length, 1]]);
    const count = (start: number): number => {
        const seen = known.get(start);
        if (seen !== undefined) return seen;
        let ways = 0;
        if (digits[start] !== "0") {
            ways = count(start + 1);
            if (start + 1 < digits.length && Number(digits.slice(start, start + 2)) <= 26) ways += count(start + 2);
        }
        known.set(start, ways);
        return ways;
    };
    return count(0);
}
`,
    "maximum-product-subarray": `function maxProduct(nums: number[]): number {
    let best = nums[0];
    let fromLeft = 1;
    let fromRight = 1;
    for (let i = 0; i < nums.length; i++) {
        fromLeft = (fromLeft || 1) * nums[i];
        fromRight = (fromRight || 1) * nums[nums.length - 1 - i];
        best = Math.max(best, fromLeft, fromRight);
    }
    return best;
}
`,
    "word-break": `function canCut(text: string, words: string[]): boolean {
    const seen = new Set([0]);
    for (const start of seen) {
        if (start === text.length) return true;
        for (const word of words) {
            if (text.startsWith(word, start)) seen.add(start + word.length);
        }
    }
    return false;
}
`,
    "longest-increasing-subsequence": `function longestIncreasing(nums: number[]): number {
    const longest: number[] = new Array(nums.length).fill(1);
    for (let end = 1; end < nums.length; end++) {
        for (let before = 0; before < end; before++) {
            if (nums[before] < nums[end]) longest[end] = Math.max(longest[end], longest[before] + 1);
        }
    }
    return Math.max(...longest);
}
`,
    "partition-equal-subset-sum": `function canSplit(nums: number[]): boolean {
    const total = nums.reduce((sum, num) => sum + num, 0);
    if (total % 2) return false;
    const half = total / 2;
    const possible: boolean[] = new Array(half + 1).fill(false);
    possible[0] = true;
    for (const num of nums) {
        for (let sum = half; sum >= num; sum--) {
            if (possible[sum - num]) possible[sum] = true;
        }
    }
    return possible[half];
}
`,
    "unique-paths": `function countPaths(rows: number, columns: number): number {
    const paths: number[] = new Array(columns).fill(1);
    for (let row = 1; row < rows; row++) {
        for (let column = 1; column < columns; column++) paths[column] += paths[column - 1];
    }
    return paths[columns - 1];
}
`,
    "longest-common-subsequence": `function longestCommon(first: string, second: string): number {
    const longest = Array.from({ length: first.length + 1 }, () => new Array<number>(second.length + 1).fill(0));
    for (let i = first.length - 1; i >= 0; i--) {
        for (let j = second.length - 1; j >= 0; j--) {
            longest[i][j] = first[i] === second[j]
                ? longest[i + 1][j + 1] + 1
                : Math.max(longest[i + 1][j], longest[i][j + 1]);
        }
    }
    return longest[0][0];
}
`,
    "best-time-to-buy-and-sell-stock-with-cooldown": `function maxProfit(prices: number[]): number {
    const profit: number[] = new Array(prices.length + 2).fill(0);
    let bestSale = -Infinity;
    for (let day = prices.length - 1; day >= 0; day--) {
        profit[day] = Math.max(profit[day + 1], bestSale - prices[day]);
        bestSale = Math.max(bestSale, prices[day] + profit[day + 2]);
    }
    return profit[0];
}
`,
    "coin-change-ii": `function countSets(coins: number[], amount: number): number {
    const known = new Map<string, number>();
    const count = (kind: number, left: number): number => {
        if (left === 0) return 1;
        if (kind === coins.length) return 0;
        const key = kind + "," + left;
        const seen = known.get(key);
        if (seen !== undefined) return seen;
        let ways = 0;
        for (let rest = left; rest >= 0; rest -= coins[kind]) ways += count(kind + 1, rest);
        known.set(key, ways);
        return ways;
    };
    return count(0, amount);
}
`,
    "target-sum": `function countWays(nums: number[], target: number): number {
    const total = nums.reduce((sum, num) => sum + num, 0);
    if (Math.abs(target) > total || (total + target) % 2) return 0;
    const plus = (total + target) / 2;
    const ways: number[] = new Array(plus + 1).fill(0);
    ways[0] = 1;
    for (const num of nums) {
        for (let sum = plus; sum >= num; sum--) ways[sum] += ways[sum - num];
    }
    return ways[plus];
}
`,
    "interleaving-string": `function isMix(first: string, second: string, mix: string): boolean {
    if (first.length + second.length !== mix.length) return false;
    const possible: boolean[] = new Array(second.length + 1).fill(false);
    for (let i = 0; i <= first.length; i++) {
        for (let j = 0; j <= second.length; j++) {
            if (i === 0 && j === 0) {
                possible[j] = true;
                continue;
            }
            const char = mix[i + j - 1];
            const fromFirst = i > 0 && possible[j] && first[i - 1] === char;
            const fromSecond = j > 0 && possible[j - 1] && second[j - 1] === char;
            possible[j] = fromFirst || fromSecond;
        }
    }
    return possible[second.length];
}
`,
    "longest-increasing-path-in-a-matrix": `function longestPath(grid: number[][]): number {
    const known: number[][] = grid.map((row) => row.map(() => 0));
    const longestFrom = (r: number, c: number): number => {
        if (known[r][c]) return known[r][c];
        let longest = 1;
        for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
            if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) continue;
            if (grid[y][x] > grid[r][c]) longest = Math.max(longest, longestFrom(y, x) + 1);
        }
        known[r][c] = longest;
        return longest;
    };
    let best = 0;
    for (let r = 0; r < grid.length; r++) {
        for (let c = 0; c < grid[0].length; c++) best = Math.max(best, longestFrom(r, c));
    }
    return best;
}
`,
    "distinct-subsequences": `function countKept(text: string, target: string): number {
    const known = new Map<string, number>();
    const count = (i: number, j: number): number => {
        if (j === target.length) return 1;
        if (text.length - i < target.length - j) return 0;
        const key = i + "," + j;
        const seen = known.get(key);
        if (seen !== undefined) return seen;
        const ways = count(i + 1, j) + (text[i] === target[j] ? count(i + 1, j + 1) : 0);
        known.set(key, ways);
        return ways;
    };
    return count(0, 0);
}
`,
    "edit-distance": `function fewestChanges(first: string, second: string): number {
    const changes = Array.from({ length: first.length + 1 }, () => new Array<number>(second.length + 1).fill(0));
    for (let i = first.length; i >= 0; i--) {
        for (let j = second.length; j >= 0; j--) {
            if (i === first.length) changes[i][j] = second.length - j;
            else if (j === second.length) changes[i][j] = first.length - i;
            else if (first[i] === second[j]) changes[i][j] = changes[i + 1][j + 1];
            else changes[i][j] = 1 + Math.min(changes[i + 1][j + 1], changes[i + 1][j], changes[i][j + 1]);
        }
    }
    return changes[0][0];
}
`,
    "burst-balloons": `function mostPoints(balloons: number[]): number {
    const row = [1, ...balloons, 1];
    const known: number[][] = row.map(() => new Array<number>(row.length).fill(-1));
    const most = (left: number, right: number): number => {
        if (right - left < 2) return 0;
        if (known[left][right] >= 0) return known[left][right];
        let best = 0;
        for (let last = left + 1; last < right; last++) {
            best = Math.max(best, most(left, last) + row[left] * row[last] * row[right] + most(last, right));
        }
        known[left][right] = best;
        return best;
    };
    return most(0, row.length - 1);
}
`,
    "regular-expression-matching": `function fits(text: string, pattern: string): boolean {
    const possible = Array.from({ length: text.length + 1 }, () => new Array<boolean>(pattern.length + 1).fill(false));
    possible[0][0] = true;
    for (let i = 0; i <= text.length; i++) {
        for (let j = 1; j <= pattern.length; j++) {
            const isStar = pattern[j - 1] === "*";
            const wanted = isStar ? pattern[j - 2] : pattern[j - 1];
            const same = i > 0 && (wanted === "." || wanted === text[i - 1]);
            if (isStar) possible[i][j] = possible[i][j - 2] || (same && possible[i - 1][j]);
            else possible[i][j] = same && possible[i - 1][j - 1];
        }
    }
    return possible[text.length][pattern.length];
}
`,
};
