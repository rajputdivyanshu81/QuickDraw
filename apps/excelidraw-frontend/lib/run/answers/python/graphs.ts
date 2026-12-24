export const GRAPHS: Record<string, string> = {
    "max-area-of-island": `class Solution:
    def maxArea(self, grid: list[list[int]]) -> int:
        rows, columns = len(grid), len(grid[0])
        seen = set()
        largest = 0
        for row in range(rows):
            for column in range(columns):
                if not grid[row][column] or (row, column) in seen:
                    continue
                seen.add((row, column))
                todo = [(row, column)]
                area = 0
                while todo:
                    r, c = todo.pop()
                    area += 1
                    for place in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                        if (
                            0 <= place[0] < rows and 0 <= place[1] < columns
                            and grid[place[0]][place[1]] and place not in seen
                        ):
                            seen.add(place)
                            todo.append(place)
                largest = max(largest, area)
        return largest
`,
    "pacific-atlantic-water-flow": `class Solution:
    def reachBothOceans(self, heights: list[list[int]]) -> list[list[int]]:
        rows, columns = len(heights), len(heights[0])

        def climb(edge):
            seen = set(edge)
            todo = list(seen)
            while todo:
                r, c = todo.pop()
                for y, x in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                    if (
                        0 <= y < rows and 0 <= x < columns
                        and (y, x) not in seen and heights[y][x] >= heights[r][c]
                    ):
                        seen.add((y, x))
                        todo.append((y, x))
            return seen

        pacific = climb([(0, c) for c in range(columns)] + [(r, 0) for r in range(rows)])
        atlantic = climb([(rows - 1, c) for c in range(columns)] + [(r, columns - 1) for r in range(rows)])
        return [[r, c] for r, c in pacific & atlantic]
`,
    "surrounded-regions": `class Solution:
    def fillSurrounded(self, board: list[list[int]]) -> None:
        rows, columns = len(board), len(board[0])
        todo = [(r, c) for r in range(rows) for c in (0, columns - 1)]
        todo += [(r, c) for c in range(columns) for r in (0, rows - 1)]
        while todo:
            r, c = todo.pop()
            if 0 <= r < rows and 0 <= c < columns and board[r][c] == 1:
                board[r][c] = 2
                todo += [(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)]
        for row in board:
            for c, value in enumerate(row):
                row[c] = 1 if value == 2 else 0
`,
    "rotting-oranges": `class Solution:
    def minutesToRot(self, grid: list[list[int]]) -> int:
        fresh = {(r, c) for r, row in enumerate(grid) for c, value in enumerate(row) if value == 1}
        rotten = {(r, c) for r, row in enumerate(grid) for c, value in enumerate(row) if value == 2}
        minutes = 0
        while fresh and rotten:
            near = {place for r, c in rotten for place in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1))}
            rotten = near & fresh
            fresh -= rotten
            minutes += 1
        return -1 if fresh else minutes
`,
    "walls-and-gates": `from collections import deque


class Solution:
    def fillDistances(self, rooms: list[list[int]]) -> None:
        rows, columns = len(rooms), len(rooms[0])
        queue = deque((r, c) for r in range(rows) for c in range(columns) if rooms[r][c] == 0)
        while queue:
            r, c = queue.popleft()
            for y, x in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if 0 <= y < rows and 0 <= x < columns and rooms[y][x] == 2147483647:
                    rooms[y][x] = rooms[r][c] + 1
                    queue.append((y, x))
`,
    "course-schedule-ii": `class Solution:
    def courseOrder(self, courses: int, pairs: list[list[int]]) -> list[int]:
        later = [[] for _ in range(courses)]
        missing = [0] * courses
        for course, first in pairs:
            later[first].append(course)
            missing[course] += 1
        order = [course for course in range(courses) if not missing[course]]
        for done in order:
            for course in later[done]:
                missing[course] -= 1
                if not missing[course]:
                    order.append(course)
        return order if len(order) == courses else []
`,
    "redundant-connection": `class Solution:
    def extraCable(self, cables: list[list[int]]) -> list[int]:
        parent = list(range(len(cables) + 1))

        def find(node):
            while parent[node] != node:
                parent[node] = parent[parent[node]]
                node = parent[node]
            return node

        for a, b in cables:
            first, second = find(a), find(b)
            if first == second:
                return [a, b]
            parent[first] = second
        return []
`,
    "number-of-connected-components": `class Solution:
    def countComponents(self, nodes: int, edges: list[list[int]]) -> int:
        parent = list(range(nodes))

        def find(node):
            while parent[node] != node:
                parent[node] = parent[parent[node]]
                node = parent[node]
            return node

        components = nodes
        for a, b in edges:
            first, second = find(a), find(b)
            if first != second:
                parent[first] = second
                components -= 1
        return components
`,
    "graph-valid-tree": `class Solution:
    def isTree(self, nodes: int, edges: list[list[int]]) -> bool:
        if len(edges) != nodes - 1:
            return False
        near = [[] for _ in range(nodes)]
        for a, b in edges:
            near[a].append(b)
            near[b].append(a)
        seen = {0}
        todo = [0]
        while todo:
            for node in near[todo.pop()]:
                if node not in seen:
                    seen.add(node)
                    todo.append(node)
        return len(seen) == nodes
`,
    "word-ladder": `from collections import defaultdict, deque


class Solution:
    def ladderLength(self, start: str, target: str, words: list[str]) -> int:
        groups = defaultdict(list)
        for word in words:
            for i in range(len(word)):
                groups[word[:i] + "*" + word[i + 1:]].append(word)
        length = {start: 1}
        queue = deque([start])
        while queue:
            word = queue.popleft()
            if word == target:
                return length[word]
            for i in range(len(word)):
                for other in groups.pop(word[:i] + "*" + word[i + 1:], []):
                    if other not in length:
                        length[other] = length[word] + 1
                        queue.append(other)
        return 0
`,
    "reconstruct-itinerary": `from collections import defaultdict


class Solution:
    def findTrip(self, tickets: list[list[str]]) -> list[str]:
        flights = defaultdict(list)
        for start, end in sorted(tickets, reverse=True):
            flights[start].append(end)
        trip = []
        path = ["JFK"]
        while path:
            if flights[path[-1]]:
                path.append(flights[path[-1]].pop())
            else:
                trip.append(path.pop())
        return trip[::-1]
`,
    "min-cost-to-connect-all-points": `class Solution:
    def connectCost(self, points: list[list[int]]) -> int:
        x, y = points[0]
        costs = {(a, b): abs(a - x) + abs(b - y) for a, b in points[1:]}
        total = 0
        while costs:
            x, y = nearest = min(costs, key=costs.get)
            total += costs.pop(nearest)
            for a, b in costs:
                costs[a, b] = min(costs[a, b], abs(a - x) + abs(b - y))
        return total
`,
    "network-delay-time": `import heapq


class Solution:
    def signalTime(self, times: list[list[int]], nodes: int, start: int) -> int:
        connections = [[] for _ in range(nodes + 1)]
        for a, b, time in times:
            connections[a].append((b, time))
        arrived = {}
        heap = [(0, start)]
        while heap:
            now, node = heapq.heappop(heap)
            if node in arrived:
                continue
            arrived[node] = now
            for other, time in connections[node]:
                if other not in arrived:
                    heapq.heappush(heap, (now + time, other))
        return max(arrived.values()) if len(arrived) == nodes else -1
`,
    "swim-in-rising-water": `import heapq


class Solution:
    def earliestTime(self, grid: list[list[int]]) -> int:
        size = len(grid)
        heap = [(grid[0][0], 0, 0)]
        seen = {(0, 0)}
        while heap:
            time, r, c = heapq.heappop(heap)
            if r == c == size - 1:
                return time
            for y, x in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if 0 <= y < size and 0 <= x < size and (y, x) not in seen:
                    seen.add((y, x))
                    heapq.heappush(heap, (max(time, grid[y][x]), y, x))
        return -1
`,
    "alien-dictionary": `class Solution:
    def letterOrder(self, words: list[str]) -> str:
        later = {letter: set() for word in words for letter in word}
        for first, second in zip(words, words[1:]):
            for a, b in zip(first, second):
                if a != b:
                    later[a].add(b)
                    break
            else:
                if len(first) > len(second):
                    return ""
        before = dict.fromkeys(later, 0)
        for letters in later.values():
            for letter in letters:
                before[letter] += 1
        order = [letter for letter in before if not before[letter]]
        for done in order:
            for letter in later[done]:
                before[letter] -= 1
                if not before[letter]:
                    order.append(letter)
        return "".join(order) if len(order) == len(later) else ""
`,
    "cheapest-flights-within-k-stops": `class Solution:
    def cheapestTrip(self, cities: int, flights: list[list[int]], start: int, target: int, stops: int) -> int:
        prices = [float("inf")] * cities
        prices[start] = 0
        for _ in range(stops + 1):
            following = prices[:]
            for a, b, price in flights:
                following[b] = min(following[b], prices[a] + price)
            prices = following
        return prices[target] if prices[target] != float("inf") else -1
`,
};
