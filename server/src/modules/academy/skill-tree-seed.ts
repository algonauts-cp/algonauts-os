import { SkillProblemPlatform } from "../../generated/prisma/client.js"

export interface SeedSkillResource {
  title: string
  url: string
  kind: "article" | "video" | "reference"
}

export interface SeedSkillProblem {
  title: string
  platform: SkillProblemPlatform
  externalId: string
  url: string
  difficulty: string
  difficultyTag?: "WARMUP" | "CORE" | "STRETCH"
  hintMarkdown?: string
  required?: boolean
}

export interface SeedSkillNodeDef {
  slug: string
  title: string
  category: string
  summary: string
  guideMarkdown: string
  tier: number
  posX: number
  posY: number
  minRequiredCount: number | null
  prerequisites: string[]
  resources: SeedSkillResource[]
  problems: SeedSkillProblem[]
}

export const DEFAULT_CP_SKILL_TREE_SEED: SeedSkillNodeDef[] = [
  // Tier 1
  {
    slug: "arrays-complexity",
    title: "Arrays, Prefix Sums & Complexity",
    category: "Foundations",
    summary:
      "Asymptotic analysis, 1D/2D prefix sums, difference arrays, and O(N) vs O(N^2) constraints.",
    guideMarkdown: `### Key Patterns
- **1D Prefix Sums:** Precompute \`pref[i + 1] = pref[i] + a[i]\` in \`O(N)\` so any range sum \`[l, r]\` answers in \`O(1)\`: \`pref[r + 1] - pref[l]\`.
- **Time Budget:** Keep operations around \`<= 10^8\` per second in C++ (\`O(N log N)\` safely handles \`N <= 2 * 10^5\`).

### C++ Starter Template
\`\`\`cpp
vector<long long> pref(n + 1, 0);
for (int i = 0; i < n; i++) {
    pref[i + 1] = pref[i] + a[i];
}
auto range_sum = [&](int l, int r) {
    return pref[r + 1] - pref[l];
};
\`\`\``,
    tier: 1,
    posX: 314,
    posY: 702,
    minRequiredCount: 2,
    prerequisites: [],
    resources: [
      {
        title: "USACO Guide — Prefix Sums",
        url: "https://usaco.guide/silver/prefix-sums",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Sum of Round Numbers",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1352A",
        url: "https://codeforces.com/problemset/problem/1352/A",
        difficulty: "800",
        difficultyTag: "WARMUP",
        hintMarkdown:
          "Extract digits from right to left using `n % 10` while multiplying a power-of-10 place value by `10` at each step.",
      },
      {
        title: "Subarray Sum Equals K",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "subarray-sum-equals-k",
        url: "https://leetcode.com/problems/subarray-sum-equals-k/",
        difficulty: "Medium",
        difficultyTag: "CORE",
        hintMarkdown:
          "Track running prefix sum `cur` and store frequencies in a hash map; add `freq[cur - k]` before incrementing `freq[cur]`.",
      },
      {
        title: "Static Range Sum Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1646",
        url: "https://cses.fi/problemset/task/1646",
        difficulty: "Intro",
        difficultyTag: "WARMUP",
        hintMarkdown:
          "Use 64-bit integers (`long long`) because array values up to `10^9` overflow 32-bit `int`.",
      },
    ],
  },
  {
    slug: "sorting-greedy",
    title: "Sorting & Greedy Thinking",
    category: "Foundations",
    summary:
      "Custom comparators, interval scheduling, exchange arguments, and greedy invariants.",
    guideMarkdown: `### Key Patterns
- **Custom Comparators:** Sort intervals by \`end\` time for max non-overlapping scheduling, or by \`start\` time for sweep-line merging.
- **Exchange Argument:** Prove greedy choice optimality by showing swapping two adjacent out-of-order elements never worsens the answer.

### Python Starter Template
\`\`\`python
intervals.sort(key=lambda x: (x[1], x[0]))
end_time = -10**18
count = 0
for l, r in intervals:
    if l >= end_time:
        count += 1
        end_time = r
\`\`\``,
    tier: 1,
    posX: 492,
    posY: 806,
    minRequiredCount: 2,
    prerequisites: [],
    resources: [
      {
        title: "USACO Guide — Greedy Sorting",
        url: "https://usaco.guide/bronze/intro-greedy",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Taxi",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "158B",
        url: "https://codeforces.com/problemset/problem/158/B",
        difficulty: "1100",
        difficultyTag: "WARMUP",
        hintMarkdown:
          "Count groups of sizes `1..4`. Pair `3`s with `1`s first, pair `2`s together, then pack leftover `2` and `1` groups.",
      },
      {
        title: "Restaurant Customers",
        platform: SkillProblemPlatform.CSES,
        externalId: "1619",
        url: "https://cses.fi/problemset/task/1619",
        difficulty: "Sort/Search",
      },
      {
        title: "Maximum Subarray",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "maximum-subarray",
        url: "https://leetcode.com/problems/maximum-subarray/",
        difficulty: "Medium",
      },
    ],
  },

  // Tier 2
  {
    slug: "two-pointers",
    title: "Two Pointers & Sliding Window",
    category: "Core Techniques",
    summary:
      "Monotonic left/right window invariants for subarrays, sorted pair sums, and window frequencies.",
    guideMarkdown:
      "Expand the right pointer while maintaining feasibility and advance the left pointer monotonically to achieve O(N) over contiguous segments.",
    tier: 2,
    posX: 668,
    posY: 710,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity", "sorting-greedy"],
    resources: [
      {
        title: "USACO Guide — Two Pointers",
        url: "https://usaco.guide/silver/two-pointers",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Books",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "279B",
        url: "https://codeforces.com/problemset/problem/279/B",
        difficulty: "1400",
      },
      {
        title: "Two Sum II — Input Array Is Sorted",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "two-sum-ii-input-array-is-sorted",
        url: "https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/",
        difficulty: "Medium",
      },
      {
        title: "Sum of Two Values",
        platform: SkillProblemPlatform.CSES,
        externalId: "1640",
        url: "https://cses.fi/problemset/task/1640",
        difficulty: "Sort/Search",
      },
    ],
  },
  {
    slug: "binary-search",
    title: "Binary Search & Search on Answer",
    category: "Core Techniques",
    summary:
      "Lower/upper bounds and monotonic predicate optimization over answer spaces.",
    guideMarkdown:
      "Whenever checking feasibility for a fixed X takes O(N) and passes a threshold predicate, binary search finds the exact optimum in O(N log MAX).",
    tier: 2,
    posX: 706,
    posY: 563,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity", "sorting-greedy"],
    resources: [
      {
        title: "USACO Guide — Binary Search",
        url: "https://usaco.guide/silver/binary-search",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Maximum Median",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1201C",
        url: "https://codeforces.com/problemset/problem/1201/C",
        difficulty: "1400",
      },
      {
        title: "Koko Eating Bananas",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "koko-eating-bananas",
        url: "https://leetcode.com/problems/koko-eating-bananas/",
        difficulty: "Medium",
      },
      {
        title: "Factory Machines",
        platform: SkillProblemPlatform.CSES,
        externalId: "1620",
        url: "https://cses.fi/problemset/task/1620",
        difficulty: "Sort/Search",
      },
    ],
  },
  {
    slug: "recursion-backtracking",
    title: "Recursion & Backtracking",
    category: "Core Techniques",
    summary:
      "Divide-and-conquer state transitions, subset/permutation search trees, and branch pruning.",
    guideMarkdown:
      "Trace recursion trees cleanly with base cases, make/undo choice invariants, and state pruning before scaling into DP and Trees.",
    tier: 2,
    posX: 329,
    posY: 534,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity"],
    resources: [
      {
        title: "CP-Algorithms — Backtracking Basics",
        url: "https://usaco.guide/bronze/complete-rec",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Special Elements / Subsets Check",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "subsets",
        url: "https://leetcode.com/problems/subsets/",
        difficulty: "Medium",
      },
      {
        title: "N-Queens",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "n-queens",
        url: "https://leetcode.com/problems/n-queens/",
        difficulty: "Hard",
      },
      {
        title: "Creating Strings",
        platform: SkillProblemPlatform.CSES,
        externalId: "1622",
        url: "https://cses.fi/problemset/task/1622",
        difficulty: "Intro",
      },
    ],
  },
  {
    slug: "number-theory",
    title: "Primes, Sieve & Modular Arithmetic",
    category: "Math & Bits",
    summary:
      "GCD/Euclidean algorithm, Sieve of Eratosthenes, binary exponentiation, and Fermat inverses.",
    guideMarkdown:
      "Prevent integer overflow under mod 10^9+7 / 998244353 and precompute factorization tables cleanly.",
    tier: 2,
    posX: 504,
    posY: 618,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity"],
    resources: [
      {
        title: "CP-Algorithms — Binary Exponentiation",
        url: "https://cp-algorithms.com/algebra/binary-exp.html",
        kind: "reference",
      },
    ],
    problems: [
      {
        title: "Number of Pairs",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1538C",
        url: "https://codeforces.com/problemset/problem/1538/C",
        difficulty: "1300",
      },
      {
        title: "Exponentiation",
        platform: SkillProblemPlatform.CSES,
        externalId: "1095",
        url: "https://cses.fi/problemset/task/1095",
        difficulty: "Math",
      },
    ],
  },

  // Tier 3
  {
    slug: "stacks-queues",
    title: "Stacks, Queues & Monotonic Deque",
    category: "Linear Structures",
    summary:
      "Next greater element, monotonic stacks/deques, and sliding-window max/min.",
    guideMarkdown:
      "Eliminate dominated candidates eagerly in monotonic stacks and queues for linear-time range nearest comparisons.",
    tier: 3,
    posX: 887,
    posY: 661,
    minRequiredCount: 2,
    prerequisites: ["two-pointers"],
    resources: [
      {
        title: "USACO Guide — Monotonic Stack",
        url: "https://usaco.guide/gold/stacks",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Min Stack",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "min-stack",
        url: "https://leetcode.com/problems/min-stack/",
        difficulty: "Medium",
      },
      {
        title: "Sliding Window Maximum",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "sliding-window-maximum",
        url: "https://leetcode.com/problems/sliding-window-maximum/",
        difficulty: "Hard",
      },
      {
        title: "Nearest Smaller Values",
        platform: SkillProblemPlatform.CSES,
        externalId: "1645",
        url: "https://cses.fi/problemset/task/1645",
        difficulty: "Sort/Search",
      },
    ],
  },
  {
    slug: "trees-bst",
    title: "Binary Trees & Binary Search Trees",
    category: "Trees & Graphs",
    summary:
      "Tree traversals (pre/in/post), BST order properties, balanced intervals, and recursive subtrees.",
    guideMarkdown:
      "Understand recursive divide-and-conquer over left/right children — the exact mental bridge to Segment Trees.",
    tier: 3,
    posX: 526,
    posY: 460,
    minRequiredCount: 2,
    prerequisites: ["recursion-backtracking", "binary-search"],
    resources: [
      {
        title: "CP-Algorithms — Tree Traversals",
        url: "https://usaco.guide/silver/dfs",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Validate Binary Search Tree",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "validate-binary-search-tree",
        url: "https://leetcode.com/problems/validate-binary-search-tree/",
        difficulty: "Medium",
      },
      {
        title: "Lowest Common Ancestor of a Binary Tree",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "lowest-common-ancestor-of-a-binary-tree",
        url: "https://leetcode.com/problems/lowest-common-ancestor-of-a-binary-tree/",
        difficulty: "Medium",
      },
    ],
  },
  {
    slug: "graph-traversal",
    title: "Graphs: Adjacency, BFS & DFS",
    category: "Trees & Graphs",
    summary:
      "Connected components, bipartiteness, cycle detection, and unweighted shortest paths via BFS.",
    guideMarkdown:
      "Model grids and relationships as adjacency lists cleanly and distinguish DFS stack trees from BFS level layers.",
    tier: 3,
    posX: 730,
    posY: 411,
    minRequiredCount: 2,
    prerequisites: ["recursion-backtracking", "stacks-queues"],
    resources: [
      {
        title: "USACO Guide — Graph Traversal",
        url: "https://usaco.guide/silver/graph-traversal",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Kefa and Park",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "580C",
        url: "https://codeforces.com/problemset/problem/580/C",
        difficulty: "1500",
      },
      {
        title: "Number of Islands",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "number-of-islands",
        url: "https://leetcode.com/problems/number-of-islands/",
        difficulty: "Medium",
      },
      {
        title: "Building Roads",
        platform: SkillProblemPlatform.CSES,
        externalId: "1666",
        url: "https://cses.fi/problemset/task/1666",
        difficulty: "Graphs",
      },
    ],
  },
  {
    slug: "bitmasks-combinatorics",
    title: "Bitmasks & Combinatorics",
    category: "Math & Bits",
    summary:
      "Bitwise subsets (1 << n), XOR invariants, nCr precomputation, and inclusion-exclusion.",
    guideMarkdown:
      "Represent subsets compactly as integers and compute modular binomials in O(1) using factorial tables.",
    tier: 3,
    posX: 550,
    posY: 303,
    minRequiredCount: 1,
    prerequisites: ["number-theory", "recursion-backtracking"],
    resources: [
      {
        title: "USACO Guide — Combinatorics",
        url: "https://usaco.guide/gold/combo",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Petr and a Combination Lock",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1097B",
        url: "https://codeforces.com/problemset/problem/1097/B",
        difficulty: "1200",
      },
      {
        title: "Two Sets",
        platform: SkillProblemPlatform.CSES,
        externalId: "1092",
        url: "https://cses.fi/problemset/task/1092",
        difficulty: "Intro",
      },
    ],
  },

  // Tier 4
  {
    slug: "dp-intro",
    title: "Dynamic Programming Foundations",
    category: "Dynamic Programming",
    summary:
      "Memoization vs tabulation, 1D/2D grid DP, knapsack states, and recurrence design.",
    guideMarkdown:
      "Define state clearly (what information future transitions need), transition cleanly, and eliminate overlapping recursion subproblems.",
    tier: 4,
    posX: 140,
    posY: 443,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity", "recursion-backtracking"],
    resources: [
      {
        title: "USACO Guide — Intro to DP",
        url: "https://usaco.guide/gold/intro-dp",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Boredom",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "455A",
        url: "https://codeforces.com/problemset/problem/455/A",
        difficulty: "1500",
      },
      {
        title: "House Robber",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "house-robber",
        url: "https://leetcode.com/problems/house-robber/",
        difficulty: "Medium",
      },
      {
        title: "Minimizing Coins",
        platform: SkillProblemPlatform.CSES,
        externalId: "1634",
        url: "https://cses.fi/problemset/task/1634",
        difficulty: "DP",
      },
    ],
  },
  {
    slug: "shortest-paths",
    title: "Shortest Paths: Dijkstra & 0-1 BFS",
    category: "Trees & Graphs",
    summary:
      "Weighted graphs via priority-queue Dijkstra, negative edges via Bellman-Ford, and Floyd-Warshall.",
    guideMarkdown:
      "Never skip stale-distance checks (`if (d > dist[u]) continue`) when popping heap entries in Dijkstra.",
    tier: 4,
    posX: 1104,
    posY: 426,
    minRequiredCount: 2,
    prerequisites: ["graph-traversal", "stacks-queues"],
    resources: [
      {
        title: "USACO Guide — Shortest Paths",
        url: "https://usaco.guide/gold/shortest-paths",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Dijkstra?",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "20C",
        url: "https://codeforces.com/problemset/problem/20/C",
        difficulty: "1900",
      },
      {
        title: "Network Delay Time",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "network-delay-time",
        url: "https://leetcode.com/problems/network-delay-time/",
        difficulty: "Medium",
      },
      {
        title: "Shortest Routes I",
        platform: SkillProblemPlatform.CSES,
        externalId: "1671",
        url: "https://cses.fi/problemset/task/1671",
        difficulty: "Graphs",
      },
    ],
  },
  {
    slug: "dsu-mst",
    title: "Disjoint Set Union (DSU) & MST",
    category: "Trees & Graphs",
    summary:
      "Path compression, union by size/rank, dynamic connectivity, and Kruskal's Minimum Spanning Tree.",
    guideMarkdown:
      "Combine sorting by edge weight with DSU to compute Minimum Spanning Trees and component counts in nearly O(alpha(N)).",
    tier: 4,
    posX: 811,
    posY: 833,
    minRequiredCount: 2,
    prerequisites: ["graph-traversal", "sorting-greedy"],
    resources: [
      {
        title: "USACO Guide — Disjoint Set Union",
        url: "https://usaco.guide/gold/dsu",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Redundant Connection",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "redundant-connection",
        url: "https://leetcode.com/problems/redundant-connection/",
        difficulty: "Medium",
      },
      {
        title: "Road Construction",
        platform: SkillProblemPlatform.CSES,
        externalId: "1676",
        url: "https://cses.fi/problemset/task/1676",
        difficulty: "Graphs",
      },
    ],
  },
  {
    slug: "tree-algorithms",
    title: "Tree DP, Diameter & Binary Lifting",
    category: "Trees & Graphs",
    summary:
      "Euler tour flattening, subtree DP, tree diameter, and O(log N) Binary Lifting LCA queries.",
    guideMarkdown:
      "Precompute up[u][k] 2^k-th ancestors cleanly to answer Lowest Common Ancestor & path aggregate queries fast.",
    tier: 4,
    posX: 912,
    posY: 500,
    minRequiredCount: 1,
    prerequisites: ["trees-bst", "graph-traversal"],
    resources: [
      {
        title: "USACO Guide — Binary Jumping LCA",
        url: "https://usaco.guide/plat/binary-jump",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Tree Diameter",
        platform: SkillProblemPlatform.CSES,
        externalId: "1131",
        url: "https://cses.fi/problemset/task/1131",
        difficulty: "Trees",
      },
      {
        title: "Company Queries I",
        platform: SkillProblemPlatform.CSES,
        externalId: "1687",
        url: "https://cses.fi/problemset/task/1687",
        difficulty: "Trees",
      },
    ],
  },

  // Tier 5 (Multi-in-degree convergence)
  {
    slug: "segment-trees",
    title: "Segment Trees & Lazy Propagation",
    category: "Range Queries",
    summary:
      "Point updates, range associative queries, and deferred lazy tag pushdown in O(log N).",
    guideMarkdown:
      "Merging Arrays, Recursive divide-and-conquer, and Binary Tree intervals unlocks Segment Trees for custom monoid queries and range updates.",
    tier: 5,
    posX: 165,
    posY: 278,
    minRequiredCount: 2,
    prerequisites: ["arrays-complexity", "recursion-backtracking", "trees-bst"],
    resources: [
      {
        title: "USACO Guide — Segment Tree",
        url: "https://usaco.guide/gold/PURS",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Xenia and Bit Operations",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "339D",
        url: "https://codeforces.com/problemset/problem/339/D",
        difficulty: "1700",
      },
      {
        title: "Ant colony",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "474F",
        url: "https://codeforces.com/problemset/problem/474/F",
        difficulty: "2100",
      },
      {
        title: "Range Sum Query — Mutable",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "range-sum-query-mutable",
        url: "https://leetcode.com/problems/range-sum-query-mutable/",
        difficulty: "Medium",
      },
      {
        title: "Dynamic Range Sum Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1648",
        url: "https://cses.fi/problemset/task/1648",
        difficulty: "Range Queries",
      },
    ],
  },
  {
    slug: "fenwick-bit",
    title: "Fenwick Tree (BIT)",
    category: "Range Queries",
    summary:
      "Lowbit (i & -i) prefix updates, coordinate compression, and inversion counting.",
    guideMarkdown:
      "Compact 10-line alternative to Segment Trees whenever your operation is invertible (prefix sum / XOR / frequency counts).",
    tier: 5,
    posX: 338,
    posY: 371,
    minRequiredCount: 1,
    prerequisites: ["arrays-complexity", "bitmasks-combinatorics"],
    resources: [
      {
        title: "CP-Algorithms — Fenwick Tree",
        url: "https://cp-algorithms.com/data_structures/fenwick.html",
        kind: "reference",
      },
    ],
    problems: [
      {
        title: "Pair of Topics (with Coordinate Compression)",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1324D",
        url: "https://codeforces.com/problemset/problem/1324/D",
        difficulty: "1400",
      },
      {
        title: "Range Update Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1651",
        url: "https://cses.fi/problemset/task/1651",
        difficulty: "Range Queries",
      },
    ],
  },
  {
    slug: "dp-advanced",
    title: "Bitmask, Digit & Range DP",
    category: "Dynamic Programming",
    summary:
      "Hamiltonian subset DP, tight-bound digit DP, and interval DP merging [l..r].",
    guideMarkdown:
      "Combine subset bitmasks with DP recurrences to handle small N <= 20 permutations and interval splitting.",
    tier: 5,
    posX: 229,
    posY: 105,
    minRequiredCount: 1,
    prerequisites: ["dp-intro", "bitmasks-combinatorics"],
    resources: [
      {
        title: "USACO Guide — Bitmask DP",
        url: "https://usaco.guide/gold/dp-bitmasks",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Longest Increasing Subsequence (n log n)",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "longest-increasing-subsequence",
        url: "https://leetcode.com/problems/longest-increasing-subsequence/",
        difficulty: "Medium",
      },
      {
        title: "Elevator Rides",
        platform: SkillProblemPlatform.CSES,
        externalId: "1653",
        url: "https://cses.fi/problemset/task/1653",
        difficulty: "DP",
      },
    ],
  },
  {
    slug: "tries-hashing",
    title: "Tries & Rolling String Hashing",
    category: "Strings",
    summary:
      "Prefix tries, binary XOR tries, and double-modulus polynomial rolling hashes.",
    guideMarkdown:
      "Compare arbitrary substrings in O(1) using dual random-base hashes and store integer bit prefixes in binary Tries.",
    tier: 5,
    posX: 745,
    posY: 239,
    minRequiredCount: 1,
    prerequisites: ["trees-bst", "number-theory"],
    resources: [
      {
        title: "USACO Guide — String Hashing",
        url: "https://usaco.guide/gold/string-hashing",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Implement Trie (Prefix Tree)",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "implement-trie-prefix-tree",
        url: "https://leetcode.com/problems/implement-trie-prefix-tree/",
        difficulty: "Medium",
      },
      {
        title: "Finding Borders",
        platform: SkillProblemPlatform.CSES,
        externalId: "1732",
        url: "https://cses.fi/problemset/task/1732",
        difficulty: "Strings",
      },
    ],
  },

  // Tier 6 (Advanced Labs)
  {
    slug: "toposort-scc",
    title: "Topological Sort & Tarjan SCC",
    category: "Advanced Graphs",
    summary:
      "DAG ordering (Kahn's algorithm), Kosaraju/Tarjan Strongly Connected Components, and 2-SAT.",
    guideMarkdown:
      "Condense any directed graph into a DAG of strongly connected components to solve DAG DP & 2-SAT constraints.",
    tier: 6,
    posX: 587,
    posY: 142,
    minRequiredCount: 1,
    prerequisites: ["graph-traversal", "stacks-queues", "dp-intro"],
    resources: [
      {
        title: "USACO Guide — Topological Sort",
        url: "https://usaco.guide/gold/toposort",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Fox And Names",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "510C",
        url: "https://codeforces.com/problemset/problem/510/C",
        difficulty: "1600",
      },
      {
        title: "Course Schedule",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "course-schedule",
        url: "https://leetcode.com/problems/course-schedule/",
        difficulty: "Medium",
      },
      {
        title: "Course Schedule (CSES)",
        platform: SkillProblemPlatform.CSES,
        externalId: "1679",
        url: "https://cses.fi/problemset/task/1679",
        difficulty: "Graphs",
      },
    ],
  },
  {
    slug: "kmp-z-function",
    title: "KMP, Z-Algorithm & Prefix Automata",
    category: "Strings",
    summary:
      "Linear-time pattern matching, prefix function transitions, and Z-array palindromic/period properties.",
    guideMarkdown:
      "Avoid hash collisions completely in exact pattern search and string periodicity problems.",
    tier: 6,
    posX: 927,
    posY: 332,
    minRequiredCount: 1,
    prerequisites: ["two-pointers", "tries-hashing"],
    resources: [
      {
        title: "CP-Algorithms — Prefix Function (KMP)",
        url: "https://cp-algorithms.com/string/prefix-function.html",
        kind: "reference",
      },
    ],
    problems: [
      {
        title: "Password",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "126B",
        url: "https://codeforces.com/problemset/problem/126/B",
        difficulty: "1700",
      },
      {
        title: "String Matching",
        platform: SkillProblemPlatform.CSES,
        externalId: "1753",
        url: "https://cses.fi/problemset/task/1753",
        difficulty: "Strings",
      },
    ],
  },
  {
    slug: "sqrt-mo",
    title: "Sqrt Decomposition & Mo's Algorithm",
    category: "Range Queries",
    summary:
      "Block decomposition and offline query reordering in O((N + Q) sqrt N).",
    guideMarkdown:
      "When updates or non-mergeable queries defeat Segment Trees, sort offline ranges by block(L) then R.",
    tier: 6,
    posX: 395,
    posY: 211,
    minRequiredCount: 1,
    prerequisites: ["two-pointers", "segment-trees"],
    resources: [
      {
        title: "CP-Algorithms — Mo's Algorithm",
        url: "https://cp-algorithms.com/data_structures/sqrt_decomposition.html",
        kind: "reference",
      },
    ],
    problems: [
      {
        title: "Powerful array / Distinct Values Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1734",
        url: "https://cses.fi/problemset/task/1734",
        difficulty: "Range Queries",
      },
    ],
  },
  {
    slug: "network-flow",
    title: "Network Flow & Bipartite Matching",
    category: "Advanced Graphs",
    summary:
      "Max-flow min-cut theorem, Dinic's blocking flow, Hopcroft-Karp matching, and min-cost flow.",
    guideMarkdown:
      "Model resource assignment, Hall's theorem matchings, and vertex/edge capacities cleanly with residual graphs.",
    tier: 6,
    posX: 930,
    posY: 145,
    minRequiredCount: 1,
    prerequisites: ["shortest-paths", "toposort-scc"],
    resources: [
      {
        title: "USACO Guide — Maximum Flow",
        url: "https://usaco.guide/adv/max-flow",
        kind: "article",
      },
    ],
    problems: [
      {
        title: "Download Speed",
        platform: SkillProblemPlatform.CSES,
        externalId: "1694",
        url: "https://cses.fi/problemset/task/1694",
        difficulty: "Adv Graphs",
      },
    ],
  },
]
