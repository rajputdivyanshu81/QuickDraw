export const GRAPHS: Record<string, string> = {
    "max-area-of-island": `function maxArea(grid: number[][]): number {
    const columns = grid[0].length;
    const cells = grid.flat();
    const parent = cells.map((_, i) => i);
    const area = [...cells];
    let largest = 0;

    function find(cell: number): number {
        while (parent[cell] !== cell) {
            parent[cell] = parent[parent[cell]];
            cell = parent[cell];
        }
        return cell;
    }

    function join(a: number, b: number): void {
        const first = find(a);
        const second = find(b);
        if (first === second) return;
        parent[first] = second;
        area[second] += area[first];
    }

    for (let i = 0; i < cells.length; i++) {
        if (cells[i] === 0) continue;
        if (i % columns > 0 && cells[i - 1] === 1) join(i, i - 1);
        if (i >= columns && cells[i - columns] === 1) join(i, i - columns);
        largest = Math.max(largest, area[find(i)]);
    }
    return largest;
}
`,
    "pacific-atlantic-water-flow": `function reachBothOceans(heights: number[][]): number[][] {
    const rows = heights.length;
    const columns = heights[0].length;
    const reached = heights.map((row) => row.map(() => 0));

    function climb(edge: number[][], ocean: number): void {
        const queue: number[][] = [];
        const visit = (r: number, c: number) => {
            if (reached[r][c] & ocean) return;
            reached[r][c] |= ocean;
            queue.push([r, c]);
        };
        for (const [r, c] of edge) visit(r, c);
        for (const [r, c] of queue) {
            for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
                if (y >= 0 && y < rows && x >= 0 && x < columns && heights[y][x] >= heights[r][c]) visit(y, x);
            }
        }
    }

    const across = heights[0].map((_, c) => c);
    const down = heights.map((_, r) => r);
    climb([...across.map((c) => [0, c]), ...down.map((r) => [r, 0])], 1);
    climb([...across.map((c) => [rows - 1, c]), ...down.map((r) => [r, columns - 1])], 2);
    return down.flatMap((r) => across.filter((c) => reached[r][c] === 3).map((c) => [r, c]));
}
`,
    "surrounded-regions": `function fillSurrounded(board: number[][]): void {
    const rows = board.length;
    const columns = board[0].length;
    const outside = rows * columns;
    const parent = Array.from({ length: outside + 1 }, (_, i) => i);

    function find(cell: number): number {
        while (parent[cell] !== cell) {
            parent[cell] = parent[parent[cell]];
            cell = parent[cell];
        }
        return cell;
    }

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
            if (board[r][c] === 0) continue;
            const cell = r * columns + c;
            if (r === 0 || c === 0 || r === rows - 1 || c === columns - 1) parent[find(cell)] = find(outside);
            if (r > 0 && board[r - 1][c] === 1) parent[find(cell)] = find(cell - columns);
            if (c > 0 && board[r][c - 1] === 1) parent[find(cell)] = find(cell - 1);
        }
    }
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
            if (find(r * columns + c) !== find(outside)) board[r][c] = 0;
        }
    }
}
`,
    "rotting-oranges": `function minutesToRot(grid: number[][]): number {
    const queue: [number, number, number][] = [];
    let fresh = 0;
    grid.forEach((row, r) => row.forEach((value, c) => {
        if (value === 2) queue.push([r, c, 0]);
        if (value === 1) fresh++;
    }));
    let minutes = 0;
    for (const [r, c, minute] of queue) {
        minutes = minute;
        for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
            if (grid[y]?.[x] !== 1) continue;
            grid[y][x] = 2;
            fresh--;
            queue.push([y, x, minute + 1]);
        }
    }
    return fresh === 0 ? minutes : -1;
}
`,
    "walls-and-gates": `function fillDistances(rooms: number[][]): void {
    const empty = 2147483647;
    let level: number[][] = [];
    rooms.forEach((row, r) => row.forEach((value, c) => {
        if (value === 0) level.push([r, c]);
    }));
    for (let steps = 1; level.length > 0; steps++) {
        const next: number[][] = [];
        for (const [r, c] of level) {
            for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
                if (rooms[y]?.[x] !== empty) continue;
                rooms[y][x] = steps;
                next.push([y, x]);
            }
        }
        level = next;
    }
}
`,
    "course-schedule-ii": `function courseOrder(courses: number, pairs: number[][]): number[] {
    const needs: number[][] = Array.from({ length: courses }, () => []);
    for (const [course, first] of pairs) needs[course].push(first);
    const state: ("new" | "open" | "done")[] = new Array(courses).fill("new");
    const order: number[] = [];

    function take(course: number): boolean {
        if (state[course] !== "new") return state[course] === "done";
        state[course] = "open";
        if (!needs[course].every(take)) return false;
        state[course] = "done";
        order.push(course);
        return true;
    }

    for (let course = 0; course < courses; course++) {
        if (!take(course)) return [];
    }
    return order;
}
`,
    "redundant-connection": `function extraCable(cables: number[][]): number[] {
    const near = new Map<number, Set<number>>();
    for (const [a, b] of cables) {
        near.set(a, (near.get(a) ?? new Set<number>()).add(b));
        near.set(b, (near.get(b) ?? new Set<number>()).add(a));
    }
    const ends = [...near.keys()].filter((node) => near.get(node)!.size === 1);
    for (const end of ends) {
        for (const other of near.get(end)!) {
            const left = near.get(other)!;
            left.delete(end);
            if (left.size === 1) ends.push(other);
        }
        near.delete(end);
    }
    return cables.filter(([a, b]) => near.has(a) && near.has(b)).pop() ?? [];
}
`,
    "number-of-connected-components": `function countComponents(nodes: number, edges: number[][]): number {
    const near: number[][] = Array.from({ length: nodes }, () => []);
    for (const [a, b] of edges) {
        near[a].push(b);
        near[b].push(a);
    }
    const seen: boolean[] = new Array(nodes).fill(false);
    let components = 0;
    for (let start = 0; start < nodes; start++) {
        if (seen[start]) continue;
        components++;
        seen[start] = true;
        const todo = [start];
        while (todo.length > 0) {
            for (const node of near[todo.pop()!]) {
                if (seen[node]) continue;
                seen[node] = true;
                todo.push(node);
            }
        }
    }
    return components;
}
`,
    "graph-valid-tree": `function isTree(nodes: number, edges: number[][]): boolean {
    const parent = Array.from({ length: nodes }, (_, i) => i);

    function find(node: number): number {
        while (parent[node] !== node) {
            parent[node] = parent[parent[node]];
            node = parent[node];
        }
        return node;
    }

    let parts = nodes;
    for (const [a, b] of edges) {
        const first = find(a);
        const second = find(b);
        if (first === second) return false;
        parent[first] = second;
        parts--;
    }
    return parts === 1;
}
`,
    "word-ladder": `function ladderLength(start: string, target: string, words: string[]): number {
    const unused = new Set(words);
    if (!unused.has(target)) return 0;
    let near = new Set([start]);
    let far = new Set([target]);
    unused.delete(start);
    unused.delete(target);
    for (let length = 2; near.size > 0; length++) {
        const next = new Set<string>();
        for (const word of near) {
            for (let i = 0; i < word.length; i++) {
                for (const letter of "abcdefghijklmnopqrstuvwxyz") {
                    const other = word.slice(0, i) + letter + word.slice(i + 1);
                    if (far.has(other)) return length;
                    if (unused.delete(other)) next.add(other);
                }
            }
        }
        near = next;
        if (near.size > far.size) [near, far] = [far, near];
    }
    return 0;
}
`,
    "reconstruct-itinerary": `function findTrip(tickets: string[][]): string[] {
    const flights = new Map<string, string[]>();
    for (const [start, end] of tickets) {
        const ends = flights.get(start);
        if (ends) ends.push(end);
        else flights.set(start, [end]);
    }
    for (const ends of flights.values()) ends.sort().reverse();
    const trip: string[] = [];

    function visit(airport: string): void {
        const ends = flights.get(airport) ?? [];
        while (ends.length > 0) visit(ends.pop()!);
        trip.push(airport);
    }

    visit("JFK");
    return trip.reverse();
}
`,
    "min-cost-to-connect-all-points": `function connectCost(points: number[][]): number {
    const parent = points.map((_, i) => i);

    function find(point: number): number {
        while (parent[point] !== point) {
            parent[point] = parent[parent[point]];
            point = parent[point];
        }
        return point;
    }

    const roads: [number, number, number][] = [];
    for (let i = 0; i < points.length; i++) {
        for (let j = 0; j < i; j++) {
            roads.push([Math.abs(points[i][0] - points[j][0]) + Math.abs(points[i][1] - points[j][1]), i, j]);
        }
    }
    roads.sort((a, b) => a[0] - b[0]);
    let total = 0;
    for (const [cost, a, b] of roads) {
        const first = find(a);
        const second = find(b);
        if (first === second) continue;
        parent[first] = second;
        total += cost;
    }
    return total;
}
`,
    "network-delay-time": `function signalTime(times: number[][], nodes: number, start: number): number {
    const arrival: number[] = new Array(nodes + 1).fill(Infinity);
    arrival[start] = 0;
    let changed = true;
    while (changed) {
        changed = false;
        for (const [a, b, time] of times) {
            if (arrival[a] + time < arrival[b]) {
                arrival[b] = arrival[a] + time;
                changed = true;
            }
        }
    }
    const last = Math.max(...arrival.slice(1));
    return last === Infinity ? -1 : last;
}
`,
    "swim-in-rising-water": `function earliestTime(grid: number[][]): number {
    const size = grid.length;
    const parent = Array.from({ length: size * size }, (_, i) => i);
    const cells: number[][] = [];
    grid.forEach((row, r) => row.forEach((height, c) => (cells[height] = [r, c])));

    function find(cell: number): number {
        while (parent[cell] !== cell) {
            parent[cell] = parent[parent[cell]];
            cell = parent[cell];
        }
        return cell;
    }

    for (let time = 0; time < cells.length; time++) {
        const [r, c] = cells[time];
        for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
            if (y < 0 || y >= size || x < 0 || x >= size || grid[y][x] > time) continue;
            parent[find(y * size + x)] = find(r * size + c);
        }
        if (find(0) === find(size * size - 1)) return time;
    }
    return -1;
}
`,
    "alien-dictionary": `function letterOrder(words: string[]): string {
    const later = new Map<string, string[]>();
    for (const letter of words.join("")) later.set(letter, []);
    for (let i = 1; i < words.length; i++) {
        const [first, second] = [words[i - 1], words[i]];
        let at = 0;
        while (at < first.length && first[at] === second[at]) at++;
        if (at === first.length) continue;
        if (at === second.length) return "";
        later.get(first[at])!.push(second[at]);
    }
    const open = new Set<string>();
    const done = new Set<string>();

    function visit(letter: string): boolean {
        if (done.has(letter)) return true;
        if (open.has(letter)) return false;
        open.add(letter);
        if (!later.get(letter)!.every(visit)) return false;
        done.add(letter);
        return true;
    }

    return [...later.keys()].every(visit) ? [...done].reverse().join("") : "";
}
`,
    "cheapest-flights-within-k-stops": `function cheapestTrip(cities: number, flights: number[][], start: number, target: number, stops: number): number {
    const leaving: [number, number][][] = Array.from({ length: cities }, () => []);
    for (const [a, b, price] of flights) leaving[a].push([b, price]);
    const lowest: number[] = new Array(cities).fill(Infinity);
    let level = new Map<number, number>([[start, 0]]);
    for (let flight = 0; flight <= stops && level.size > 0; flight++) {
        const next = new Map<number, number>();
        for (const [city, paid] of level) {
            for (const [other, price] of leaving[city]) {
                if (paid + price >= lowest[other]) continue;
                lowest[other] = paid + price;
                next.set(other, paid + price);
            }
        }
        level = next;
    }
    return lowest[target] === Infinity ? -1 : lowest[target];
}
`,
};
