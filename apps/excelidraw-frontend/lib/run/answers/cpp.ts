/** What to write in place of the first two lines of the function in the starter. Only for tests: it must never reach the site. */
export const CPP_ANSWERS: Record<string, string> = {
    "two-sum": `
        unordered_map<int, int> seen;
        for (int i = 0; i < (int)nums.size(); i++) {
            auto other = seen.find(target - nums[i]);
            if (other != seen.end()) return {other->second, i};
            seen.insert({nums[i], i});
        }
        return {};`,
    "valid-brackets": `
        stack<char> open;
        for (char c : s) {
            if (c == '(') open.push(')');
            else if (c == '[') open.push(']');
            else if (c == '{') open.push('}');
            else if (open.empty() || open.top() != c) return false;
            else open.pop();
        }
        return open.empty();`,
    "reverse-linked-list": `
        ListNode* done = nullptr;
        while (head) {
            ListNode* next = head->next;
            head->next = done;
            done = head;
            head = next;
        }
        return done;`,
    "longest-unique-substring": `
        unordered_map<char, int> after;
        int start = 0, best = 0;
        for (int i = 0; i < (int)s.size(); i++) {
            start = max(start, after[s[i]]);
            after[s[i]] = i + 1;
            best = max(best, i + 1 - start);
        }
        return best;`,
    "group-anagrams": `
        unordered_map<string, int> places;
        vector<vector<string>> groups;
        for (const string& word : words) {
            string letters = word;
            sort(letters.begin(), letters.end());
            auto place = places.insert({letters, (int)groups.size()});
            if (place.second) groups.push_back({});
            groups[place.first->second].push_back(word);
        }
        return groups;`,
    "search-rotated-array": `
        int low = 0, high = (int)nums.size() - 1;
        while (low <= high) {
            int middle = (low + high) / 2;
            if (nums[middle] == target) return middle;
            bool isLeft = nums[low] <= nums[middle]
                ? nums[low] <= target && target < nums[middle]
                : !(nums[middle] < target && target <= nums[high]);
            if (isLeft) high = middle - 1;
            else low = middle + 1;
        }
        return -1;`,
    "tree-level-order": `
        vector<vector<int>> levels;
        queue<TreeNode*> nodes;
        if (root) nodes.push(root);
        while (!nodes.empty()) {
            vector<int> level;
            for (int left = (int)nodes.size(); left > 0; left--) {
                TreeNode* node = nodes.front();
                nodes.pop();
                level.push_back(node->val);
                if (node->left) nodes.push(node->left);
                if (node->right) nodes.push(node->right);
            }
            levels.push_back(level);
        }
        return levels;`,
    "count-islands": `
        int rows = (int)grid.size(), columns = (int)grid[0].size(), count = 0;
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < columns; c++) {
                if (!grid[r][c]) continue;
                count++;
                vector<pair<int, int>> open = {{r, c}};
                while (!open.empty()) {
                    int y = open.back().first, x = open.back().second;
                    open.pop_back();
                    if (y < 0 || x < 0 || y == rows || x == columns || !grid[y][x]) continue;
                    grid[y][x] = 0;
                    open.push_back({y + 1, x});
                    open.push_back({y - 1, x});
                    open.push_back({y, x + 1});
                    open.push_back({y, x - 1});
                }
            }
        }
        return count;`,
    "course-schedule": `
        vector<vector<int>> next(courses);
        vector<int> missing(courses, 0);
        for (const vector<int>& pair : pairs) {
            next[pair[1]].push_back(pair[0]);
            missing[pair[0]]++;
        }
        vector<int> ready;
        for (int i = 0; i < courses; i++) if (!missing[i]) ready.push_back(i);
        for (size_t i = 0; i < ready.size(); i++) {
            for (int course : next[ready[i]]) if (--missing[course] == 0) ready.push_back(course);
        }
        return (int)ready.size() == courses;`,
    "coin-change": `
        vector<int> fewest(amount + 1, amount + 1);
        fewest[0] = 0;
        for (int sum = 1; sum <= amount; sum++) {
            for (int coin : coins) if (coin <= sum) fewest[sum] = min(fewest[sum], fewest[sum - coin] + 1);
        }
        return fewest[amount] > amount ? -1 : fewest[amount];`,
    "merge-sorted-lists": `
        auto isLater = [](ListNode* a, ListNode* b) { return a->val > b->val; };
        priority_queue<ListNode*, vector<ListNode*>, decltype(isLater)> heads(isLater);
        for (ListNode* list : lists) if (list) heads.push(list);
        ListNode start;
        ListNode* last = &start;
        while (!heads.empty()) {
            last->next = heads.top();
            last = last->next;
            heads.pop();
            if (last->next) heads.push(last->next);
        }
        return start.next;`,
    "trapped-rain-water": `
        int left = 0, right = (int)heights.size() - 1, leftWall = 0, rightWall = 0, water = 0;
        while (left < right) {
            leftWall = max(leftWall, heights[left]);
            rightWall = max(rightWall, heights[right]);
            if (leftWall < rightWall) water += leftWall - heights[left++];
            else water += rightWall - heights[right--];
        }
        return water;`,
    "linked-list-cycle": `
        for (ListNode* fast = head; fast && fast->next;) {
            head = head->next;
            fast = fast->next->next;
            if (head == fast) return true;
        }
        return false;`,
    "copy-list-with-random-pointer": `
        unordered_map<Node*, Node*> copies{{nullptr, nullptr}};
        for (Node* node = head; node; node = node->next) copies[node] = new Node(node->val);
        for (Node* node = head; node; node = node->next) {
            copies[node]->next = copies[node->next];
            copies[node]->random = copies[node->random];
        }
        return copies[head];`,
    "clone-graph": `
        unordered_map<Node*, Node*> copies{{nullptr, nullptr}};
        function<Node*(Node*)> copy = [&](Node* one) {
            if (copies.count(one)) return copies[one];
            Node* made = copies[one] = new Node(one->val);
            for (Node* other : one->neighbors) made->neighbors.push_back(copy(other));
            return made;
        };
        return copy(node);`,
};
