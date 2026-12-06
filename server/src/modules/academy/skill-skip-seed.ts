export interface SeedSkipQuestion {
  prompt: string
  options: [string, string, string, string]
  correctIndex: number
  explanation: string
}

export interface SeedSkipChallenge {
  title: string
  externalId: string
  url: string
  difficulty: string
}

export interface SeedSkipNodeConfig {
  questions: SeedSkipQuestion[]
  challenges: SeedSkipChallenge[]
}

export const DEFAULT_SKIP_TEST_SEED_BY_SLUG: Record<
  string,
  SeedSkipNodeConfig
> = {
  "arrays-complexity": {
    questions: [
      {
        prompt:
          "Given an array A of length N <= 2e5, what is the worst-case time complexity to answer Q <= 2e5 range sum queries L..R using a 1D prefix sum array?",
        options: [
          "O(N * Q)",
          "O(N + Q)",
          "O(N log N + Q)",
          "O(Q log N)",
        ],
        correctIndex: 1,
        explanation:
          "Building the prefix array takes O(N) once and each range sum pref[R] - pref[L-1] answers in O(1), yielding O(N + Q).",
      },
      {
        prompt:
          "How do you apply Q offline range-add updates (+V on [L, R]) on an initial zero array of size N before reading the final array?",
        options: [
          "Update pref[i] += V for i in [L..R]",
          "Set diff[L] += V and diff[R + 1] -= V, then take prefix sums",
          "Build a Fenwick tree and run range updates inside a nested loop",
          "Sort queries by R and scan backward",
        ],
        correctIndex: 1,
        explanation:
          "A difference array performs each range increment in O(1) and recovers final values via one O(N) prefix pass.",
      },
      {
        prompt:
          "In C++ / Java / JS, approximately how many simple elementary operations pass within a 1.0 second Codeforces time limit?",
        options: ["~10^5 ops", "~10^6 ops", "~10^8 ops", "~10^10 ops"],
        correctIndex: 2,
        explanation:
          "CP judges execute roughly 10^8 simple loop operations per second, so O(N^2) passes near N <= 5000 while N <= 2e5 requires O(N log N) or O(N).",
      },
    ],
    challenges: [
      {
        title: "Kuriyama Mirai's Stones",
        externalId: "433B",
        url: "https://codeforces.com/problemset/problem/433/B",
        difficulty: "1200",
      },
    ],
  },
  "sorting-greedy": {
    questions: [
      {
        prompt:
          "To select the maximum number of pairwise non-overlapping intervals from N segments [l_i, r_i], in what order should you sort them greedily?",
        options: [
          "Increasing start time l_i",
          "Increasing length (r_i - l_i)",
          "Increasing end time r_i",
          "Decreasing start time l_i",
        ],
        correctIndex: 2,
        explanation:
          "Picking the earliest finishing interval leaves the largest remaining suffix of time for future intervals (exchange argument).",
      },
      {
        prompt:
          "Which exchange invariant proves swapping adjacent elements A[i], A[j] increases or preserves optimality when minimizing weighted completion time Σ w_i * C_i?",
        options: [
          "Sort by decreasing duration t_i",
          "Sort by decreasing w_i / t_i",
          "Sort by increasing w_i + t_i",
          "Sort by decreasing w_i - t_i",
        ],
        correctIndex: 1,
        explanation:
          "Comparing order (a, b) vs (b, a), weighted delay decreases iff w_a * t_b > w_b * t_a, i.e., w_a/t_a > w_b/t_b.",
      },
      {
        prompt:
          "Can C++ std::sort guarantee worst-case O(N log N) even on adversarial inputs?",
        options: [
          "No, introsort is O(N^2) worst case",
          "Yes — Introsort switches to Heapsort if recursion depth exceeds 2 log N",
          "Only if input values fit in 32 bits",
          "Only when using std::greater<>",
        ],
        correctIndex: 1,
        explanation:
          "GCC libstdc++ uses Introsort (Quicksort + Heapsort fallback + Insertion Sort), guaranteeing O(N log N) worst-case time.",
      },
    ],
    challenges: [
      {
        title: "Balanced Team",
        externalId: "1133C",
        url: "https://codeforces.com/problemset/problem/1133/C",
        difficulty: "1200",
      },
    ],
  },
  "two-pointers": {
    questions: [
      {
        prompt:
          "Why does a standard variable-length sliding window fail to find the longest subarray with sum == K if negative integers are allowed?",
        options: [
          "Array sorting destroys indices",
          "Expanding or shrinking the right/left boundary no longer changes the sum monotonically",
          "Prefix sums cannot contain negative values",
          "64-bit integers overflow",
        ],
        correctIndex: 1,
        explanation:
          "Two-pointer shrinkage assumes monotonicity; with negative elements, shrinking L might increase or decrease the sum, requiring prefix-sum + hash map.",
      },
      {
        prompt:
          "If array A has length N and both L and R only advance from 0 to N without resetting L, what is the amortized complexity of a two-pointer loop?",
        options: ["O(N log N)", "O(N^2)", "O(N)", "O(sqrt(N))"],
        correctIndex: 2,
        explanation:
          "Each pointer makes at most N steps across the whole run, so total inner iterations cannot exceed 2N -> O(N).",
      },
      {
        prompt:
          "In 3-SUM (find a+b+c = T), after sorting the array in O(N log N), what is the optimal deterministic time complexity using two pointers?",
        options: ["O(N^3)", "O(N^2 log N)", "O(N^2)", "O(N log N)"],
        correctIndex: 2,
        explanation:
          "Fix each outer index i in O(N) and solve 2-SUM on suffix [i+1..N-1] with left/right pointers in O(N), total O(N^2).",
      },
    ],
    challenges: [
      {
        title: "Number of Ways / Three Parts of the Array",
        externalId: "1006C",
        url: "https://codeforces.com/problemset/problem/1006/C",
        difficulty: "1200",
      },
    ],
  },
  "binary-search": {
    questions: [
      {
        prompt:
          "When binary searching for the MINIMUM feasible integer X in [lo, hi] where check(X) becomes true for all X >= X*, which update keeps convergence safe without infinite loop?",
        options: [
          "mid = (lo + hi) / 2; if (ok) hi = mid - 1 else lo = mid",
          "mid = lo + Math.floor((hi - lo) / 2); if (ok) { ans = mid; hi = mid - 1 } else lo = mid + 1",
          "mid = lo + Math.floor((hi - lo) / 2); if (ok) hi = mid + 1 else lo = mid",
          "Always loop while (lo < hi - 2)",
        ],
        correctIndex: 1,
        explanation:
          "Recording ans = mid and moving hi = mid - 1 or lo = mid + 1 strictly shrinks the search range every step and avoids rounding stalls.",
      },
      {
        prompt:
          "Roughly how many iterations should you run a fixed-iteration real-valued binary search (answer accurate to 10^-9 over range 10^9)?",
        options: ["15 iterations", "30 iterations", "60 to 100 iterations", "10^4 iterations"],
        correctIndex: 2,
        explanation:
          "60 iterations narrow an interval of width 10^9 by 2^-60 ~ 10^-18, achieving IEEE-754 precision safely without epsilon termination loops.",
      },
      {
        prompt:
          "In C++, given sorted vector v, what does upper_bound(v.begin(), v.end(), x) return?",
        options: [
          "First element >= x",
          "First element > x",
          "Last element <= x",
          "Last element == x",
        ],
        correctIndex: 1,
        explanation:
          "lower_bound returns first >= x; upper_bound returns first > x. The difference equals count of elements equal to x.",
      },
    ],
    challenges: [
      {
        title: "K-th Not Divisible by n",
        externalId: "1352C",
        url: "https://codeforces.com/problemset/problem/1352/C",
        difficulty: "1200",
      },
    ],
  },
  "recursion-backtracking": {
    questions: [
      {
        prompt:
          "How many permutations exist for N distinct items, and what is the maximum N normally feasible for pure backtracking generation within 1 second?",
        options: [
          "2^N, N <= 25",
          "N!, N <= 10 or 11",
          "N^2, N <= 10^4",
          "N!, N <= 20",
        ],
        correctIndex: 1,
        explanation:
          "10! = 3,628,800 and 11! = 39.9M; beyond N = 11 factorial backtracking exceeds typical 1s time limits without heavy pruning.",
      },
      {
        prompt:
          "What must every recursive backtracking call undo before returning to its parent caller?",
        options: [
          "Re-sort the original array",
          "Restore mutable shared state (used flags, path push/pop, board placements)",
          "Garbage collect the stack frame manually",
          "Double the recursion depth",
        ],
        correctIndex: 1,
        explanation:
          "Shared state mutations must be symmetrically reverted after the recursive call so sibling branches see the clean parent state.",
      },
      {
        prompt:
          "What does Meet-in-the-Middle split a subset problem of size N = 40 into?",
        options: [
          "40 greedy passes",
          "Two halves of size 20 (2^20 ~ 10^6 states each) combined via sorting/hashing",
          "One BFS of depth 40",
          "A quadratic DP table of size 40x40",
        ],
        correctIndex: 1,
        explanation:
          "Splitting N = 40 into two groups of 20 drops complexity from O(2^40) down to O(2^(N/2) * N).",
      },
    ],
    challenges: [
      {
        title: "Lucky Numbers (easy)",
        externalId: "96B",
        url: "https://codeforces.com/problemset/problem/96/B",
        difficulty: "1300",
      },
    ],
  },
  "number-theory": {
    questions: [
      {
        prompt:
          "Using Fermat's Little Theorem with prime M = 10^9 + 7, what is the modular inverse of non-zero A mod M?",
        options: [
          "A^(M - 1) mod M",
          "A^(M - 2) mod M",
          "(M - A) mod M",
          "gcd(A, M)",
        ],
        correctIndex: 1,
        explanation:
          "For prime M not dividing A, A^(M-1) = 1 (mod M), hence A^-1 = A^(M-2) mod M, computed in O(log M) via binary exponentiation.",
      },
      {
        prompt: "What is the time complexity of the Sieve of Eratosthenes up to N?",
        options: ["O(N sqrt(N))", "O(N log log N)", "O(N^2)", "O(N)"],
        correctIndex: 1,
        explanation:
          "Summing N / p over primes p <= N gives N * H_primes = O(N log log N).",
      },
      {
        prompt:
          "Why does (a - b) % M sometimes produce a negative integer in C++/Java/JS, and how do you normalize it into [0, M-1]?",
        options: [
          "Use Math.abs(a - b)",
          "Compute ((a - b) % M + M) % M",
          "Add 1 to M",
          "Signed overflow is automatically positive",
        ],
        correctIndex: 1,
        explanation:
          "Remainder operators in C-family languages preserve sign of the dividend, so adding M and taking % M guarantees a value in [0, M-1].",
      },
    ],
    challenges: [
      {
        title: "T-primes",
        externalId: "230B",
        url: "https://codeforces.com/problemset/problem/230/B",
        difficulty: "1300",
      },
    ],
  },
  "stacks-queues": {
    questions: [
      {
        prompt:
          "Using a monotonic decreasing stack to compute the Previous Greater Element for each element of an array of size N takes what total time?",
        options: ["O(N^2)", "O(N log N)", "O(N)", "O(1)"],
        correctIndex: 2,
        explanation:
          "Every index is pushed once and popped at most once across the entire traversal, yielding O(N) amortized total work.",
      },
      {
        prompt:
          "Which data structure computes sliding-window maximum over all windows of fixed width W in strictly O(N) time?",
        options: [
          "Binary max-heap",
          "Monotonic deque storing candidate indices",
          "Sorted balanced BST (std::set)",
          "Disjoint Set Union",
        ],
        correctIndex: 1,
        explanation:
          "A monotonic deque evicts expired front indices (< i - W + 1) and dominated back elements (<= nums[i]) in O(1) amortized per step.",
      },
      {
        prompt:
          "How does 0-1 BFS find shortest paths on graphs whose edge weights are strictly {0, 1} in O(V + E)?",
        options: [
          "Priority queue min-heap",
          "Push 0-weight neighbors to deque front and 1-weight neighbors to deque back",
          "Run Floyd-Warshall",
          "DFS with memoization",
        ],
        correctIndex: 1,
        explanation:
          "Front-pushing zero-cost edges preserves the monotonic non-decreasing distance order in a deque without O(log V) heap overhead.",
      },
    ],
    challenges: [
      {
        title: "Alternating Current",
        externalId: "343B",
        url: "https://codeforces.com/problemset/problem/343/B",
        difficulty: "1600",
      },
    ],
  },
  "trees-bst": {
    questions: [
      {
        prompt:
          "How many edges does a connected undirected tree with N vertices always have?",
        options: ["N", "N - 1", "N + 1", "2N - 1"],
        correctIndex: 1,
        explanation:
          "Any tree on N vertices has exact edge count N - 1 and a unique simple path between every pair of nodes.",
      },
      {
        prompt:
          "An Euler tour recording entry (tin[u]) and exit (tout[u]) timestamps checks whether u is an ancestor of v in O(1) via which condition?",
        options: [
          "tin[u] < tin[v] and tout[u] < tout[v]",
          "tin[u] <= tin[v] and tout[v] <= tout[u]",
          "depth[u] > depth[v]",
          "tin[u] == tout[v]",
        ],
        correctIndex: 1,
        explanation:
          "Node u enters the DFS call stack before v and finishes after v's entire subtree completes.",
      },
      {
        prompt:
          "Which traversal of a valid Binary Search Tree yields its keys in sorted ascending order?",
        options: ["Preorder", "Postorder", "Inorder", "Level-order BFS"],
        correctIndex: 2,
        explanation:
          "Inorder (left -> node -> right) visits all smaller keys before the root and all larger keys after it.",
      },
    ],
    challenges: [
      {
        title: "Queen",
        externalId: "1143C",
        url: "https://codeforces.com/problemset/problem/1143/C",
        difficulty: "1400",
      },
    ],
  },
  "graph-traversal": {
    questions: [
      {
        prompt:
          "Why does a single BFS correctly check whether an undirected graph is bipartite in O(V + E)?",
        options: [
          "BFS only checks if edges == V",
          "Attempt 2-coloring layer-by-layer; an edge between two same-color vertices detects an odd cycle",
          "BFS sorts vertices by degree",
          "All trees are non-bipartite",
        ],
        correctIndex: 1,
        explanation:
          "A graph is bipartite if and only if it contains no odd-length cycle, which manifests as a same-color edge during 2-coloring.",
      },
      {
        prompt:
          "When running shortest-path BFS from multiple starting sources simultaneously, how should the queue be initialized?",
        options: [
          "Run V separate BFS traversals and merge lazily",
          "Enqueue ALL source nodes at distance 0 before popping any node",
          "Use DFS instead",
          "Sort sources by node ID",
        ],
        correctIndex: 1,
        explanation:
          "Multi-source BFS pushes every distance-0 origin first, preserving global shortest distance monotonicity across the wave.",
      },
      {
        prompt:
          "How do you find shortest paths on an unweighted graph using adjacency lists in optimal complexity?",
        options: [
          "Dijkstra in O(E log V)",
          "BFS in O(V + E)",
          "DFS tracking minimum path",
          "Bellman-Ford in O(V * E)",
        ],
        correctIndex: 1,
        explanation:
          "Because every edge costs 1, BFS visits nodes in non-decreasing distance order in O(V + E).",
      },
    ],
    challenges: [
      {
        title: "Cyclic Components",
        externalId: "977E",
        url: "https://codeforces.com/problemset/problem/977/E",
        difficulty: "1500",
      },
    ],
  },
  "bitmasks-combinatorics": {
    questions: [
      {
        prompt:
          "How do you test if the k-th bit (0-indexed) of integer mask is set, and how do you isolate its lowest set bit?",
        options: [
          "(mask & (1 << k)) != 0 and mask & (-mask)",
          "(mask | k) and mask ^ 1",
          "(mask >> k) == 0 and ~mask",
          "mask % (2*k) and mask + 1",
        ],
        correctIndex: 0,
        explanation:
          "Two's complement negation flips bits below the lowest set bit + 1, making mask & -mask isolate that lowest 1 bit.",
      },
      {
        prompt:
          "What is the total time complexity of iterating over ALL submasks of ALL masks for a universe of N bits using for (sub = mask; sub; sub = (sub - 1) & mask)?",
        options: ["O(4^N)", "O(3^N)", "O(2^N * N)", "O(N * 2^N)"],
        correctIndex: 1,
        explanation:
          "Each of the N elements is either outside mask, inside (mask minus sub), or inside sub (3 choices per bit -> 3^N total iterations).",
      },
      {
        prompt: "What does A ^ A equal, and why is XOR useful in CP problems?",
        options: [
          "2*A; always doubles sum",
          "0; XOR is self-inverse, associative, and bitwise independent",
          "1; preserves primes",
          "-1; flips all bits",
        ],
        correctIndex: 1,
        explanation:
          "Because A ^ A = 0 and bit positions don't carry, prefix XOR recovers range XOR in O(1) and bit-wise counting reduces complexity.",
      },
    ],
    challenges: [
      {
        title: "Powers Of Two",
        externalId: "1095C",
        url: "https://codeforces.com/problemset/problem/1095/C",
        difficulty: "1400",
      },
    ],
  },
  "dp-intro": {
    questions: [
      {
        prompt:
          "In 0/1 Knapsack (each item used at most once) using a 1D rolling array dp[0..W], why MUST capacity w iterate backward from W down to weight[i]?",
        options: [
          "To save memory allocation calls",
          "So dp[w - weight[i]] still reflects the PREVIOUS item row, preventing reusing item i multiple times",
          "Backward loops are cached better by CPUs",
          "To support negative weights",
        ],
        correctIndex: 1,
        explanation:
          "Iterating forward mixes current-row updates (unbounded knapsack); iterating backward ensures each item contributes at most once.",
      },
      {
        prompt:
          "What two properties define when Dynamic Programming applies cleanly over pure greedy?",
        options: [
          "Fixed array length and sorted keys",
          "Optimal substructure and overlapping subproblems",
          "Even vertex degrees and planarity",
          "Prime modulo and integer coordinates",
        ],
        correctIndex: 1,
        explanation:
          "Memoization/tabulation eliminates exponential recomputation whenever optimal solutions compose recursively across repeated states.",
      },
      {
        prompt:
          "Given coins of denominations and target sum S, what is the transition to COUNT ordered combinations vs UNORDERED coin ways?",
        options: [
          "Both have identical loop orders",
          "Outer loop sum, inner loop coins counts permutations; outer loop coins, inner loop sum counts combinations",
          "Sorting coins is sufficient for both",
          "Only BFS counts combinations",
        ],
        correctIndex: 1,
        explanation:
          "Processing coin-by-coin fixes a canonical non-decreasing coin choice sequence, eliminating duplicate permutation counts.",
      },
    ],
    challenges: [
      {
        title: "Vacations",
        externalId: "698A",
        url: "https://codeforces.com/problemset/problem/698/A",
        difficulty: "1400",
      },
    ],
  },
  "shortest-paths": {
    questions: [
      {
        prompt:
          "When does Dijkstra's algorithm fail to produce correct shortest paths even with a min-priority queue?",
        options: [
          "Graphs with self-loops",
          "Graphs containing negative edge weights",
          "Disconnected graphs",
          "Dense graphs with E ~ V^2",
        ],
        correctIndex: 1,
        explanation:
          "Dijkstra assumes settled vertices cannot later receive a shorter path; negative edges violate that invariant (use Bellman-Ford or SPFA).",
      },
      {
        prompt:
          "In Lazy Dijkstra with C++ priority_queue (duplicate entries pushed cleanly), what stale-entry check guarantees O((V + E) log E) behavior?",
        options: [
          "Skip popped pair if popped_dist != dist[u]",
          "Clear priority queue after each relaxation",
          "Store edges sorted in adjacency matrix",
          "Use max-heap without negation",
        ],
        correctIndex: 0,
        explanation:
          "Ignoring outdated heap entries whose distance exceeds the already-improved dist[u] prevents O(V*E) redundant neighbor scans.",
      },
      {
        prompt:
          "In Floyd-Warshall all-pairs shortest path DP dp[k][i][j], why MUST the intermediate vertex loop k be the OUTERMOST loop?",
        options: [
          "To keep matrix symmetric",
          "So dp[i][j] transitions only through allowed prefix {1..k} consistently",
          "To avoid 64-bit integers",
          "So disconnected edges stay 0",
        ],
        correctIndex: 1,
        explanation:
          "The recurrence builds shortest paths allowing intermediate nodes in {1..k} progressively from {1..k-1}; placing k inside computes incomplete paths.",
      },
    ],
    challenges: [
      {
        title: "Jzzhu and Cities",
        externalId: "449B",
        url: "https://codeforces.com/problemset/problem/449/B",
        difficulty: "2000",
      },
    ],
  },
  "dsu-mst": {
    questions: [
      {
        prompt:
          "Combining Path Compression and Union by Rank/Size gives what amortized time complexity per DSU operation over M operations on N elements?",
        options: ["O(log N)", "O(alpha(N)) — effectively O(1)", "O(sqrt(N))", "O(N)"],
        correctIndex: 1,
        explanation:
          "Tarjan's inverse Ackermann function alpha(N) <= 4 for any N <= 10^80.",
      },
      {
        prompt:
          "How does Kruskal's algorithm construct a Minimum Spanning Tree of a weighted graph?",
        options: [
          "Run BFS from vertex 1",
          "Sort all edges ascending by weight and add edge (u, v) iff find(u) != find(v)",
          "Remove heaviest cycles using DFS only",
          "Always pick max-degree edges first",
        ],
        correctIndex: 1,
        explanation:
          "Safe-edge cut property ensures greedily uniting distinct components in increasing weight order yields the global MST in O(E log E).",
      },
      {
        prompt:
          "Why does DSU typically NOT support efficient edge deletions unless using rollback DSU with offline segment tree over time?",
        options: [
          "Path compression destroys original parent structure irreversibly",
          "Edge weights must be negative",
          "Size arrays cannot store integers",
          "find() is O(N)",
        ],
        correctIndex: 0,
        explanation:
          "Path compression flattens parent pointers destructively; rollback DSU omits path compression (preserving O(log N) per step) to undo updates via a stack.",
      },
    ],
    challenges: [
      {
        title: "Love Rescue",
        externalId: "939D",
        url: "https://codeforces.com/problemset/problem/939/D",
        difficulty: "1600",
      },
    ],
  },
  "tree-algorithms": {
    questions: [
      {
        prompt:
          "How much memory and query time does Binary Lifting require to answer LCA(u, v) queries on an N-node tree?",
        options: [
          "O(N) space, O(1) query without RMQ",
          "O(N log N) preprocessing/space and O(log N) per query",
          "O(N^2) space, O(1) query",
          "O(N) space, O(N) query",
        ],
        correctIndex: 1,
        explanation:
          "Storing up[u][k] = 2^k-th ancestor of u precomputes in O(N log N) and lifts deeper nodes + jumps in O(log N).",
      },
      {
        prompt:
          "Given LCA distances dist_from_root[u], what is the distance between two tree nodes u and v?",
        options: [
          "depth[u] + depth[v]",
          "dist[u] + dist[v] - 2 * dist[LCA(u, v)]",
          "|dist[u] - dist[v]|",
          "dist[LCA(u, v)] * 2",
        ],
        correctIndex: 1,
        explanation:
          "Subtracting twice the root-to-LCA prefix removes the shared overlap from the path sum.",
      },
      {
        prompt:
          "What is a fundamental property of a Tree Centroid?",
        options: [
          "It always has degree 1",
          "Removing it splits the tree into subtrees each of size <= floor(N / 2)",
          "It maximizes the sum of distances to all leaves",
          "There can be 10 centroids in any tree",
        ],
        correctIndex: 1,
        explanation:
          "Every tree has 1 or 2 centroids whose removal halves maximum component size, guaranteeing O(log N) recursion depth in Centroid Decomposition.",
      },
    ],
    challenges: [
      {
        title: "Tree Queries",
        externalId: "1328E",
        url: "https://codeforces.com/problemset/problem/1328/E",
        difficulty: "1600",
      },
    ],
  },
  "segment-trees": {
    questions: [
      {
        prompt:
          "In a 1-indexed array representation of a recursive Segment Tree over N elements, what safe array size avoids out-of-bounds memory corruption?",
        options: ["2 * N", "4 * N", "N log N", "N + 5"],
        correctIndex: 1,
        explanation:
          "If N is just above a power of two (2^k + 1), the tree reaches power-of-two capacity 2^(k+2) < 4*N.",
      },
      {
        prompt:
          "When applying lazy propagation for range-assign or range-add updates, WHEN must a node push its pending lazy tag down to its children?",
        options: [
          "Never push on queries, only on builds",
          "Before descending recursively into left/right children on BOTH queries and partial updates",
          "Only at leaf nodes",
          "Only at the root node after all queries finish",
        ],
        correctIndex: 1,
        explanation:
          "Children hold stale aggregates until their parent's lazy tag is pushed down prior to recursive traversal.",
      },
      {
        prompt:
          "To support associative merge queries (like maximum contiguous subarray sum), what property MUST the combine(left, right) node summary satisfy?",
        options: [
          "Must be invertible (like addition/XOR)",
          "Must form a closed associative monoid combining left and right summaries in O(1)",
          "Elements must be sorted",
          "All queries must be offline",
        ],
        correctIndex: 1,
        explanation:
          "Segment trees do not require invertibility—only associative O(1) merging of left and right node structs (prefixMax, suffixMax, best, totalSum).",
      },
    ],
    challenges: [
      {
        title: "Knight Tournament",
        externalId: "356A",
        url: "https://codeforces.com/problemset/problem/356/A",
        difficulty: "1500",
      },
    ],
  },
  "fenwick-bit": {
    questions: [
      {
        prompt:
          "In a 1-indexed Fenwick Tree (Binary Indexed Tree), how do you step forward during update vs step down during prefix query?",
        options: [
          "Update i -= i&-i; Query i += i&-i",
          "Update i += i&-i (up to N); Query i -= i&-i (down to 1)",
          "Always i *= 2",
          "Always i = (i + N) / 2",
        ],
        correctIndex: 1,
        explanation:
          "Updates propagate upward to covering buckets (i += lowbit(i)) while prefix sums peel trailing blocks (i -= lowbit(i)).",
      },
      {
        prompt:
          "Compared to a Segment Tree, what is a key limitation of a single standard Fenwick Tree?",
        options: [
          "Higher constant factor",
          "Requires an inverse operation (like + or XOR) to answer general [L..R] queries via pref(R) - pref(L-1), so min/max range [L..R] needs workarounds",
          "Cannot do point updates in O(log N)",
          "Uses 8*N memory",
        ],
        correctIndex: 1,
        explanation:
          "BIT naturally supports prefix aggregates [1..R]; range [L..R] requires group invertibility, whereas max/min on arbitrary [L..R] doesn't.",
      },
      {
        prompt:
          "Why does Coordinate Compression pair naturally with a Fenwick Tree when array values range up to 10^9?",
        options: [
          "It hashes values into floating point",
          "It maps up to N unique values into dense ranks 1..N so the BIT table fits in O(N) memory",
          "It converts queries into MSTs",
          "It avoids sorting altogether",
        ],
        correctIndex: 1,
        explanation:
          "Sorting + deduplicating values maps arbitrary 64-bit values into indices [1..U] (U <= N) for fast BIT inversions/order stats.",
      },
    ],
    challenges: [
      {
        title: "Enemy is weak",
        externalId: "61E",
        url: "https://codeforces.com/problemset/problem/61/E",
        difficulty: "1900",
      },
    ],
  },
  "dp-advanced": {
    questions: [
      {
        prompt:
          "How does Bitmask / Subset DP represent visited states in TSP over N <= 20 vertices?",
        options: [
          "A 20-dimensional array",
          "dp[mask][last] where mask is a 20-bit integer subset (2^N * N states)",
          "Greedy nearest neighbor sorting",
          "Union-Find with N edges",
        ],
        correctIndex: 1,
        explanation:
          "Compressing vertex subsets into integer bitmasks enables O(2^N * N^2) exact optimization for N <= 20.",
      },
      {
        prompt:
          "In Tree DP calculating subtree sizes/answers or Rerooting DP, how does Rerooting compute answers rooted at EVERY node u in O(N) total time?",
        options: [
          "Run DFS N times from each root in O(N^2)",
          "Run one bottom-up DFS from root 1, then a second top-down DFS updating parent contribution when moving root u -> child v",
          "Apply Dijkstra from every leaf",
          "Convert tree into complete graph",
        ],
        correctIndex: 1,
        explanation:
          "Two DFS passes reuse computed sibling/subtree aggregates in O(1) or O(deg) per edge shift -> O(N) overall.",
      },
      {
        prompt:
          "What complexity does patience sorting / binary-search tail array achieve for Longest Increasing Subsequence (LIS)?",
        options: ["O(N^2)", "O(N log N)", "O(N^3)", "O(2^N)"],
        correctIndex: 1,
        explanation:
          "Maintaining tails[len] = smallest possible end of an increasing subsequence of length len and updating via lower_bound runs in O(N log N).",
      },
    ],
    challenges: [
      {
        title: "Tree Painting",
        externalId: "1187E",
        url: "https://codeforces.com/problemset/problem/1187/E",
        difficulty: "2100",
      },
    ],
  },
  "tries-hashing": {
    questions: [
      {
        prompt:
          "How does a Binary Bitwise Trie find the maximum XOR pair A[i] ^ A[j] in O(N * log(MAX_VAL))?",
        options: [
          "Iterate over all N^2 pairs",
          "Walk MSB-to-LSB greedily taking the OPPOSITE bit (1 ^ bit) branch whenever present",
          "Sort the array and XOR adjacent elements",
          "Run KMP on bit strings",
        ],
        correctIndex: 1,
        explanation:
          "Higher bits strictly outweigh all lower bits combined (2^k > sum_{j<k} 2^j), so greedy bit selection at MSB->LSB is exact.",
      },
      {
        prompt:
          "Why is Double Polynomial Rolling Hash (two distinct large prime bases/moduli) strongly recommended in Codeforces contests?",
        options: [
          "Single hash overflows 128-bit ints",
          "Single-mod 10^9+7 hashes can be hacked by birthday-paradox / deterministic Thue-Morse collisions",
          "Double hash makes substrings compare in O(N)",
          "It automatically avoids building prefix arrays",
        ],
        correctIndex: 1,
        explanation:
          "In open hacking phases, deterministic single-base collisions can be constructed easily; random or double modulo hashing drops collision odds near 10^-18.",
      },
      {
        prompt:
          "With precomputed prefix hashes H[0..N] and base powers P[0..N] mod M, in what time can you compare ANY two substrings S[l1..r1] and S[l2..r2]?",
        options: ["O(r1 - l1)", "O(1)", "O(log N)", "O(N)"],
        correctIndex: 1,
        explanation:
          "Substring hash computes in O(1) via (H[r+1] - H[l] * P[r-l+1]) mod M.",
      },
    ],
    challenges: [
      {
        title: "Watto and Mechanism",
        externalId: "514C",
        url: "https://codeforces.com/problemset/problem/514/C",
        difficulty: "1600",
      },
    ],
  },
  "toposort-scc": {
    questions: [
      {
        prompt:
          "Using Kahn's algorithm for Topological Sort, how do you definitively detect whether the directed graph contains at least one cycle?",
        options: [
          "Any edge has weight 0",
          "Kahn's queue empties before popping all V vertices (processed count < V)",
          "Some node has out-degree 0",
          "Graph is disconnected",
        ],
        correctIndex: 1,
        explanation:
          "Nodes inside or reachable only through directed cycles never drop to in-degree 0, leaving fewer than V emitted vertices.",
      },
      {
        prompt:
          "What structure does condensing every Strongly Connected Component (SCC) into a single super-node produce?",
        options: [
          "Always a rooted binary tree",
          "A Directed Acyclic Graph (condensation DAG) topologically ordered automatically by Kosaraju's second DFS",
          "A complete graph",
          "An Eulerian tour",
        ],
        correctIndex: 1,
        explanation:
          "By collapsing mutually reachable cycles into single SCC nodes, no directed cycles remain between distinct SCCs.",
      },
      {
        prompt:
          "In 2-SAT via implication graph, a Boolean formula is unsatisfiable if and only if for some variable x:",
        options: [
          "x has an edge to y",
          "x and !x lie in the SAME Strongly Connected Component",
          "x has in-degree 0",
          "The graph has > 2 edges",
        ],
        correctIndex: 1,
        explanation:
          "If x ->* !x and !x ->* x hold simultaneously, no truth assignment can satisfy both implications.",
      },
    ],
    challenges: [
      {
        title: "Checkposts",
        externalId: "427C",
        url: "https://codeforces.com/problemset/problem/427/C",
        difficulty: "1700",
      },
    ],
  },
  "kmp-z-function": {
    questions: [
      {
        prompt:
          "What does the KMP prefix function pi[i] store for a string S of length N?",
        options: [
          "Length of longest palindrome centered at i",
          "Length of the longest PROPER prefix of S[0..i] that is also a suffix of S[0..i]",
          "Count of distinct characters in S[0..i]",
          "Z-value at N - i - 1",
        ],
        correctIndex: 1,
        explanation:
          "pi[i] tracks proper border length of prefix S[0..i], enabling O(N + M) linear pattern matching without re-scanning matched characters.",
      },
      {
        prompt:
          "Why does Z-algorithm (or KMP) find the smallest period p dividing length N of string S in O(N)?",
        options: [
          "Check if i + z[i] == N or test whether p = N - pi[N - 1] divides N",
          "Factor N into primes only",
          "Check all suffixes quadratically",
          "Sort cyclic shifts",
        ],
        correctIndex: 0,
        explanation:
          "The minimal string border gives minimal candidate period p = N - pi[N - 1]; if N % p == 0 then p is the exact shortest period.",
      },
      {
        prompt:
          "What is the total time and memory complexity of building KMP's pi array or Z-array?",
        options: ["O(N log N) time", "O(N) time and O(N) space", "O(N^2) time", "O(1) time"],
        correctIndex: 1,
        explanation:
          "Amortized rollback in KMP and the [L, R] Z-box window guarantee at most 2N character comparisons -> strictly O(N).",
      },
    ],
    challenges: [
      {
        title: "Prefixes and Suffixes",
        externalId: "432D",
        url: "https://codeforces.com/problemset/problem/432/D",
        difficulty: "2000",
      },
    ],
  },
  "sqrt-mo": {
    questions: [
      {
        prompt:
          "For Q offline range queries on an array of size N with O(1) add/remove transitions, what block size B optimizes Mo's Algorithm complexity?",
        options: [
          "B = log2(N)",
          "B ~ N / sqrt(Q) (or sqrt(N)), yielding O((N + Q) * sqrt(N))",
          "B = N / 2",
          "B = 2",
        ],
        correctIndex: 1,
        explanation:
          "Right pointer moves O(N) per block ((N/B) * N) while left pointer moves O(B) per query (Q * B); balancing at B ~ sqrt(N) optimizes total steps.",
      },
      {
        prompt:
          "What optimization prevents Mo's right pointer from zig-zagging across block boundaries on consecutive blocks?",
        options: [
          "Sort odd-numbered blocks by R DESCENDING and even blocks by R ASCENDING",
          "Disable path compression",
          "Use 32-bit floats for indices",
          "Run queries twice",
        ],
        correctIndex: 0,
        explanation:
          "Hilbert curve or odd-even alternating R sort nearly halves total R pointer movement in practice.",
      },
      {
        prompt:
          "Does standard Mo's algorithm handle live interleaved point updates without modifying queries?",
        options: [
          "Yes identically",
          "No — standard Mo's requires offline static arrays (or 3D Mo's with timestamp dimension achieving O(N^(5/3)))",
          "Yes in O(N)",
          "Only if N is prime",
        ],
        correctIndex: 1,
        explanation:
          "Mutations invalidate previously traversed subarrays unless time-traveling with a third time index t.",
      },
    ],
    challenges: [
      {
        title: "Little Elephant and Array",
        externalId: "220B",
        url: "https://codeforces.com/problemset/problem/220/B",
        difficulty: "1800",
      },
    ],
  },
  "network-flow": {
    questions: [
      {
        prompt:
          "What fundamental theorem links Max-Flow from s to t with partitioning vertices between S and T?",
        options: [
          "Euler's Formula",
          "Max-Flow Min-Cut Theorem (max s-t flow equals minimum s-t cut capacity)",
          "Cayley's Formula",
          "Master Theorem",
        ],
        correctIndex: 1,
        explanation:
          "Once no augmenting path remains in the residual graph, reachable vertices S from s define an s-t cut of exact capacity equal to the flow.",
      },
      {
        prompt:
          "What is Dinic's worst-case time complexity on unit-capacity bipartite graphs (Hopcroft-Karp equivalence) with V vertices and E edges?",
        options: ["O(V^2 * E)", "O(E * sqrt(V))", "O(V!)", "O(E^2)"],
        correctIndex: 1,
        explanation:
          "For unit networks and bipartite matching, level graph phases finish in O(sqrt(V)) iterations, giving O(E sqrt(V)).",
      },
      {
        prompt:
          "Why does Dinic maintain a `ptr[]` (current-arc optimization) array inside each blocking-flow DFS phase?",
        options: [
          "To reverse residual edge capacities randomly",
          "To avoid re-scanning dead saturated edges within the same level graph phase (keeping phase work O(V * E))",
          "To sort vertices by capacity",
          "To find negative cycles",
        ],
        correctIndex: 1,
        explanation:
          "Each dead-end edge is discarded once per level phase, ensuring blocking flow runs in O(V * E) instead of exponential DFS paths.",
      },
    ],
    challenges: [
      {
        title: "Array and Operations",
        externalId: "498C",
        url: "https://codeforces.com/problemset/problem/498/C",
        difficulty: "2100",
      },
    ],
  },
}
