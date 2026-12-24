export const ARRAYS: Record<string, string> = {
    "contains-duplicate": `function hasDuplicate(nums: number[]): boolean {
    const sorted = [...nums].sort((a, b) => a - b);
    return sorted.some((num, i) => i > 0 && num === sorted[i - 1]);
}
`,
    "valid-anagram": `function isAnagram(first: string, second: string): boolean {
    if (first.length !== second.length) return false;
    const counts = new Array<number>(26).fill(0);
    for (let i = 0; i < first.length; i++) {
        counts[first.charCodeAt(i) - 97]++;
        counts[second.charCodeAt(i) - 97]--;
    }
    return counts.every((count) => count === 0);
}
`,
    "top-frequent-elements": `function topFrequent(nums: number[], count: number): number[] {
    const times = new Map<number, number>();
    for (const num of nums) times.set(num, (times.get(num) ?? 0) + 1);
    const byTimes: number[][] = Array.from({ length: nums.length + 1 }, () => []);
    for (const [num, often] of times) byTimes[often].push(num);
    const top: number[] = [];
    for (let often = nums.length; top.length < count; often--) top.push(...byTimes[often]);
    return top;
}
`,
    "product-except-self": `function productExceptSelf(nums: number[]): number[] {
    const before = nums.map(() => 1);
    const after = nums.map(() => 1);
    for (let i = 1; i < nums.length; i++) before[i] = before[i - 1] * nums[i - 1];
    for (let i = nums.length - 2; i >= 0; i--) after[i] = after[i + 1] * nums[i + 1];
    return nums.map((_, i) => before[i] * after[i]);
}
`,
    "valid-sudoku": `function isValidSudoku(board: string[]): boolean {
    const rows = new Array<number>(9).fill(0);
    const columns = new Array<number>(9).fill(0);
    const boxes = new Array<number>(9).fill(0);
    for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
            if (board[r][c] === ".") continue;
            const bit = 1 << Number(board[r][c]);
            const box = Math.floor(r / 3) * 3 + Math.floor(c / 3);
            if ((rows[r] | columns[c] | boxes[box]) & bit) return false;
            rows[r] |= bit;
            columns[c] |= bit;
            boxes[box] |= bit;
        }
    }
    return true;
}
`,
    "encode-decode-strings": `function encode(texts: string[]): string {
    return texts.map((text) => text.split("/").join("//") + "/;").join("");
}

function decode(encoded: string): string[] {
    const texts: string[] = [];
    let text = "";
    for (let i = 0; i < encoded.length; i++) {
        if (encoded[i] !== "/") {
            text += encoded[i];
            continue;
        }
        i++;
        if (encoded[i] === "/") {
            text += "/";
        } else {
            texts.push(text);
            text = "";
        }
    }
    return texts;
}
`,
    "longest-consecutive-sequence": `function longestConsecutive(nums: number[]): number {
    const lengths = new Map<number, number>();
    let best = 0;
    for (const num of nums) {
        if (lengths.has(num)) continue;
        const left = lengths.get(num - 1) ?? 0;
        const right = lengths.get(num + 1) ?? 0;
        const length = left + 1 + right;
        lengths.set(num, length);
        lengths.set(num - left, length);
        lengths.set(num + right, length);
        best = Math.max(best, length);
    }
    return best;
}
`,
    "valid-palindrome": `function isPalindrome(text: string): boolean {
    const counts = (char: string) => /[a-z0-9]/i.test(char);
    let left = 0;
    let right = text.length - 1;
    while (left < right) {
        if (!counts(text[left])) left++;
        else if (!counts(text[right])) right--;
        else if (text[left++].toLowerCase() !== text[right--].toLowerCase()) return false;
    }
    return true;
}
`,
    "two-sum-sorted": `function twoSumSorted(nums: number[], target: number): number[] {
    for (let i = 0; i < nums.length; i++) {
        const other = target - nums[i];
        let low = i + 1;
        let high = nums.length - 1;
        while (low <= high) {
            const middle = (low + high) >> 1;
            if (nums[middle] === other) return [i + 1, middle + 1];
            if (nums[middle] < other) low = middle + 1;
            else high = middle - 1;
        }
    }
    return [];
}
`,
    "three-sum": `function threeSum(nums: number[]): number[][] {
    const times = new Map<number, number>();
    for (const num of nums) times.set(num, (times.get(num) ?? 0) + 1);
    const values = [...times.keys()].sort((a, b) => a - b);
    const groups: number[][] = [];
    for (let i = 0; i < values.length; i++) {
        for (let j = i; j < values.length; j++) {
            const last = 0 - values[i] - values[j];
            if (last < values[j]) break;
            const needed = 1 + Number(last === values[i]) + Number(last === values[j]);
            if (i === j && times.get(values[i])! < 2) continue;
            if ((times.get(last) ?? 0) >= needed) groups.push([values[i], values[j], last]);
        }
    }
    return groups;
}
`,
    "container-with-most-water": `function mostWater(heights: number[]): number {
    let left = 0;
    let right = heights.length - 1;
    let best = 0;
    while (left < right) {
        const level = Math.min(heights[left], heights[right]);
        best = Math.max(best, level * (right - left));
        while (left < right && heights[left] <= level) left++;
        while (left < right && heights[right] <= level) right--;
    }
    return best;
}
`,
    "best-time-to-buy-and-sell-stock": `function maxProfit(prices: number[]): number {
    let profit = 0;
    let best = 0;
    for (let i = 1; i < prices.length; i++) {
        profit = Math.max(0, profit + prices[i] - prices[i - 1]);
        best = Math.max(best, profit);
    }
    return best;
}
`,
    "longest-repeating-character-replacement": `function longestAfterChanges(text: string, changes: number): number {
    let best = 0;
    for (const letter of new Set(text)) {
        let start = 0;
        let others = 0;
        for (let end = 0; end < text.length; end++) {
            if (text[end] !== letter) others++;
            while (others > changes) {
                if (text[start] !== letter) others--;
                start++;
            }
            best = Math.max(best, end - start + 1);
        }
    }
    return best;
}
`,
    "permutation-in-string": `function hasPermutation(word: string, text: string): boolean {
    const free = new Map<string, number>();
    for (const letter of word) free.set(letter, (free.get(letter) ?? 0) + 1);
    let start = 0;
    for (let end = 0; end < text.length; end++) {
        free.set(text[end], (free.get(text[end]) ?? 0) - 1);
        while (free.get(text[end])! < 0) {
            free.set(text[start], free.get(text[start])! + 1);
            start++;
        }
        if (end - start + 1 === word.length) return true;
    }
    return false;
}
`,
    "minimum-window-substring": `function minWindow(text: string, letters: string): string {
    const needed = new Map<string, number>();
    for (const letter of letters) needed.set(letter, (needed.get(letter) ?? 0) + 1);
    const places = [...text].map((_, i) => i).filter((i) => needed.has(text[i]));
    const found = new Map<string, number>();
    let complete = 0;
    let first = 0;
    let best = "";
    for (const end of places) {
        const count = (found.get(text[end]) ?? 0) + 1;
        found.set(text[end], count);
        if (count === needed.get(text[end])) complete++;
        while (complete === needed.size) {
            const start = places[first++];
            if (!best || end - start + 1 < best.length) best = text.slice(start, end + 1);
            const left = found.get(text[start])! - 1;
            found.set(text[start], left);
            if (left < needed.get(text[start])!) complete--;
        }
    }
    return best;
}
`,
    "sliding-window-maximum": `function maxInWindows(nums: number[], size: number): number[] {
    const fromLeft = [...nums];
    const fromRight = [...nums];
    for (let i = 1; i < nums.length; i++) {
        if (i % size) fromLeft[i] = Math.max(fromLeft[i - 1], nums[i]);
        const j = nums.length - 1 - i;
        if ((j + 1) % size) fromRight[j] = Math.max(fromRight[j + 1], nums[j]);
    }
    const largest: number[] = [];
    for (let i = 0; i + size <= nums.length; i++) {
        largest.push(Math.max(fromRight[i], fromLeft[i + size - 1]));
    }
    return largest;
}
`,
};
