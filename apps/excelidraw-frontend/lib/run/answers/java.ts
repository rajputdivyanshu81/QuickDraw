/** What to write in place of the first two lines of the function in the starter. Only for tests: it must never reach the site. */
export const JAVA_ANSWERS: Record<string, string> = {
    "two-sum": `
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            Integer other = seen.get(target - nums[i]);
            if (other != null) return new int[]{other, i};
            seen.putIfAbsent(nums[i], i);
        }
        return new int[0];`,
    "valid-brackets": `
        Deque<Character> open = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            int kind = "([{".indexOf(c);
            if (kind >= 0) open.push(")]}".charAt(kind));
            else if (open.isEmpty() || open.pop() != c) return false;
        }
        return open.isEmpty();`,
    "reverse-linked-list": `
        ListNode done = null;
        while (head != null) {
            ListNode next = head.next;
            head.next = done;
            done = head;
            head = next;
        }
        return done;`,
    "longest-unique-substring": `
        Map<Character, Integer> after = new HashMap<>();
        int start = 0;
        int best = 0;
        for (int i = 0; i < s.length(); i++) {
            start = Math.max(start, after.getOrDefault(s.charAt(i), 0));
            after.put(s.charAt(i), i + 1);
            best = Math.max(best, i + 1 - start);
        }
        return best;`,
    "group-anagrams": `
        Map<String, List<String>> groups = new LinkedHashMap<>();
        for (String word : words) {
            char[] letters = word.toCharArray();
            Arrays.sort(letters);
            groups.computeIfAbsent(new String(letters), key -> new ArrayList<>()).add(word);
        }
        return new ArrayList<>(groups.values());`,
    "search-rotated-array": `
        int low = 0;
        int high = nums.length - 1;
        while (low <= high) {
            int middle = (low + high) / 2;
            if (nums[middle] == target) return middle;
            boolean isLeft = nums[low] <= nums[middle]
                ? nums[low] <= target && target < nums[middle]
                : !(nums[middle] < target && target <= nums[high]);
            if (isLeft) high = middle - 1;
            else low = middle + 1;
        }
        return -1;`,
    "tree-level-order": `
        List<List<Integer>> levels = new ArrayList<>();
        Queue<TreeNode> nodes = new ArrayDeque<>();
        if (root != null) nodes.add(root);
        while (!nodes.isEmpty()) {
            List<Integer> level = new ArrayList<>();
            for (int left = nodes.size(); left > 0; left--) {
                TreeNode node = nodes.remove();
                level.add(node.val);
                if (node.left != null) nodes.add(node.left);
                if (node.right != null) nodes.add(node.right);
            }
            levels.add(level);
        }
        return levels;`,
    "count-islands": `
        int count = 0;
        Deque<int[]> open = new ArrayDeque<>();
        for (int r = 0; r < grid.length; r++) {
            for (int c = 0; c < grid[0].length; c++) {
                if (grid[r][c] == 0) continue;
                count++;
                open.push(new int[]{r, c});
                while (!open.isEmpty()) {
                    int[] at = open.pop();
                    if (at[0] < 0 || at[1] < 0 || at[0] == grid.length || at[1] == grid[0].length) continue;
                    if (grid[at[0]][at[1]] == 0) continue;
                    grid[at[0]][at[1]] = 0;
                    open.push(new int[]{at[0] + 1, at[1]});
                    open.push(new int[]{at[0] - 1, at[1]});
                    open.push(new int[]{at[0], at[1] + 1});
                    open.push(new int[]{at[0], at[1] - 1});
                }
            }
        }
        return count;`,
    "course-schedule": `
        List<List<Integer>> next = new ArrayList<>();
        for (int i = 0; i < courses; i++) next.add(new ArrayList<>());
        int[] missing = new int[courses];
        for (int[] pair : pairs) {
            next.get(pair[1]).add(pair[0]);
            missing[pair[0]]++;
        }
        Queue<Integer> ready = new ArrayDeque<>();
        for (int i = 0; i < courses; i++) if (missing[i] == 0) ready.add(i);
        int done = 0;
        for (; !ready.isEmpty(); done++) {
            for (int course : next.get(ready.remove())) {
                if (--missing[course] == 0) ready.add(course);
            }
        }
        return done == courses;`,
    "coin-change": `
        int[] fewest = new int[amount + 1];
        Arrays.fill(fewest, amount + 1);
        fewest[0] = 0;
        for (int sum = 1; sum <= amount; sum++) {
            for (int coin : coins) {
                if (coin <= sum) fewest[sum] = Math.min(fewest[sum], fewest[sum - coin] + 1);
            }
        }
        return fewest[amount] > amount ? -1 : fewest[amount];`,
    "merge-sorted-lists": `
        PriorityQueue<ListNode> heads = new PriorityQueue<>((a, b) -> Integer.compare(a.val, b.val));
        for (ListNode list : lists) if (list != null) heads.add(list);
        ListNode start = new ListNode();
        ListNode last = start;
        while (!heads.isEmpty()) {
            last.next = heads.remove();
            last = last.next;
            if (last.next != null) heads.add(last.next);
        }
        return start.next;`,
    "trapped-rain-water": `
        int left = 0;
        int right = heights.length - 1;
        int leftWall = 0;
        int rightWall = 0;
        int water = 0;
        while (left < right) {
            leftWall = Math.max(leftWall, heights[left]);
            rightWall = Math.max(rightWall, heights[right]);
            if (leftWall < rightWall) water += leftWall - heights[left++];
            else water += rightWall - heights[right--];
        }
        return water;`,
    "linked-list-cycle": `
        for (ListNode fast = head; fast != null && fast.next != null;) {
            head = head.next;
            fast = fast.next.next;
            if (head == fast) return true;
        }
        return false;`,
    "copy-list-with-random-pointer": `
        Map<Node, Node> copies = new HashMap<>();
        for (Node node = head; node != null; node = node.next) copies.put(node, new Node(node.val));
        for (Node node = head; node != null; node = node.next) {
            copies.get(node).next = copies.get(node.next);
            copies.get(node).random = copies.get(node.random);
        }
        return copies.get(head);`,
    "clone-graph": `
        if (node == null) return null;
        Map<Node, Node> copies = new HashMap<>(Map.of(node, new Node(node.val)));
        Deque<Node> waiting = new ArrayDeque<>(List.of(node));
        while (!waiting.isEmpty()) {
            Node one = waiting.remove();
            for (Node other : one.neighbors) {
                if (!copies.containsKey(other)) {
                    copies.put(other, new Node(other.val));
                    waiting.add(other);
                }
                copies.get(one).neighbors.add(copies.get(other));
            }
        }
        return copies.get(node);`,
};
