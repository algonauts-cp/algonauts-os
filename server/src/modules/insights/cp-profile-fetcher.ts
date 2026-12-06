const CF_API_BASE = "https://codeforces.com/api"
const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql/"
const CODECHEF_USER_BASE = "https://www.codechef.com/users"
const GITHUB_API_BASE = "https://api.github.com/users"
const PLATFORM_TIMEOUT_MS = 10_000

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

export interface CodeforcesLiveSnapshot {
  platform: "codeforces"
  handle: string
  status: "ok" | "error" | "not_linked"
  error?: string
  rating: number | null
  maxRating: number | null
  rankTitle: string | null
  maxRankTitle: string | null
  problemsSolvedTotal: number
  problemsSolved7d: number
  problemsSolved30d: number
  recentContests: Array<{
    contestName: string
    oldRating: number
    newRating: number
    delta: number
    dateIso: string
  }>
  ratingBuckets: {
    upTo1100: number
    r1200to1400: number
    r1500to1700: number
    r1800Plus: number
  }
  verdictBreakdown: {
    ok: number
    wrongAnswer: number
    timeLimit: number
    runtimeOrOther: number
  }
  topTags: Array<{ tag: string; solved: number }>
  weakCoreTags: string[]
  avgSolvedRating: number | null
}

export interface LeetCodeLiveSnapshot {
  platform: "leetcode"
  handle: string
  status: "ok" | "error" | "not_linked"
  error?: string
  totalSolved: number
  easySolved: number
  mediumSolved: number
  hardSolved: number
  acceptanceRatePct: number | null
  contestRating: number | null
  contestsAttended: number
  globalRanking: number | null
  topPercentage: number | null
  topTags: Array<{ tag: string; solved: number; level: string }>
  weakAdvancedTags: string[]
  topLanguages: Array<{ language: string; solved: number }>
}

export interface CodeChefLiveSnapshot {
  platform: "codechef"
  handle: string
  status: "ok" | "error" | "not_linked"
  error?: string
  rating: number | null
  maxRating: number | null
  stars: number | null
  division: string | null
  globalRank: number | null
  totalSolved: number | null
}

export interface GitHubLiveSnapshot {
  platform: "github"
  handle: string
  status: "ok" | "error" | "not_linked"
  error?: string
  publicRepos: number
  followers: number
  topLanguages: string[]
  recentRepos: Array<{ name: string; language: string | null; stars: number }>
}

export interface MemberCrossPlatformReport {
  fetchedAt: string
  codeforces: CodeforcesLiveSnapshot
  leetcode: LeetCodeLiveSnapshot
  codechef: CodeChefLiveSnapshot
  github: GitHubLiveSnapshot
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
): Promise<globalThis.Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS),
  })
}

const CORE_CF_TOPICS = [
  "dp",
  "graphs",
  "trees",
  "binary search",
  "greedy",
  "two pointers",
  "data structures",
  "number theory",
]

const CORE_LC_ADVANCED_TOPICS = [
  "Dynamic Programming",
  "Backtracking",
  "Divide and Conquer",
  "Trie",
  "Union-Find",
  "Monotonic Stack",
]

export async function fetchCodeforcesDeepProfile(
  handle: string | null | undefined,
): Promise<CodeforcesLiveSnapshot> {
  const clean = handle?.trim()
  if (!clean) {
    return {
      platform: "codeforces",
      handle: "",
      status: "not_linked",
      rating: null,
      maxRating: null,
      rankTitle: null,
      maxRankTitle: null,
      problemsSolvedTotal: 0,
      problemsSolved7d: 0,
      problemsSolved30d: 0,
      recentContests: [],
      ratingBuckets: {
        upTo1100: 0,
        r1200to1400: 0,
        r1500to1700: 0,
        r1800Plus: 0,
      },
      verdictBreakdown: {
        ok: 0,
        wrongAnswer: 0,
        timeLimit: 0,
        runtimeOrOther: 0,
      },
      topTags: [],
      weakCoreTags: [],
      avgSolvedRating: null,
    }
  }

  try {
    const enc = encodeURIComponent(clean)
    const [infoRes, ratingRes, statusRes] = await Promise.all([
      fetchWithTimeout(`${CF_API_BASE}/user.info?handles=${enc}`, {
        headers: { Accept: "application/json" },
      }),
      fetchWithTimeout(`${CF_API_BASE}/user.rating?handle=${enc}`, {
        headers: { Accept: "application/json" },
      }).catch(() => null),
      fetchWithTimeout(
        `${CF_API_BASE}/user.status?handle=${enc}&from=1&count=500`,
        { headers: { Accept: "application/json" } },
      ).catch(() => null),
    ])

    const infoJson = (await infoRes.json()) as {
      status: string
      comment?: string
      result?: Array<{
        handle: string
        rating?: number
        maxRating?: number
        rank?: string
        maxRank?: string
      }>
    }

    if (!infoRes.ok || infoJson.status !== "OK" || !infoJson.result?.[0]) {
      throw new Error(
        infoJson.comment ?? `Codeforces returned HTTP ${infoRes.status}`,
      )
    }

    const user = infoJson.result[0]
    const ratingChanges =
      ratingRes && ratingRes.ok
        ? (((await ratingRes.json()) as {
            status: string
            result?: Array<{
              contestName: string
              oldRating: number
              newRating: number
              ratingUpdateTimeSeconds: number
            }>
          }).result ?? [])
        : []

    const submissions =
      statusRes && statusRes.ok
        ? (((await statusRes.json()) as {
            status: string
            result?: Array<{
              creationTimeSeconds: number
              verdict?: string
              problem: {
                contestId?: number
                problemsetName?: string
                index?: string
                name?: string
                rating?: number
                tags?: string[]
              }
            }>
          }).result ?? [])
        : []

    const nowSec = Math.floor(Date.now() / 1000)
    const sevenDaysAgo = nowSec - 7 * 86400
    const thirtyDaysAgo = nowSec - 30 * 86400

    const solvedKeys = new Set<string>()
    const solved7d = new Set<string>()
    const solved30d = new Set<string>()
    const tagCounts = new Map<string, number>()
    const ratingBuckets = {
      upTo1100: 0,
      r1200to1400: 0,
      r1500to1700: 0,
      r1800Plus: 0,
    }
    let solvedRatingSum = 0
    let solvedRatingCount = 0

    const verdictBreakdown = {
      ok: 0,
      wrongAnswer: 0,
      timeLimit: 0,
      runtimeOrOther: 0,
    }

    for (const sub of submissions) {
      if (sub.verdict === "OK") {
        verdictBreakdown.ok += 1
        const pKey = [
          sub.problem.contestId ?? sub.problem.problemsetName ?? "cf",
          sub.problem.index ?? "",
          sub.problem.name ?? "",
        ].join(":")

        const isNewProblem = !solvedKeys.has(pKey)
        solvedKeys.add(pKey)
        if (sub.creationTimeSeconds >= sevenDaysAgo) solved7d.add(pKey)
        if (sub.creationTimeSeconds >= thirtyDaysAgo) solved30d.add(pKey)

        if (isNewProblem) {
          if (typeof sub.problem.rating === "number") {
            solvedRatingSum += sub.problem.rating
            solvedRatingCount += 1
            if (sub.problem.rating <= 1100) ratingBuckets.upTo1100 += 1
            else if (sub.problem.rating <= 1400) ratingBuckets.r1200to1400 += 1
            else if (sub.problem.rating <= 1700) ratingBuckets.r1500to1700 += 1
            else ratingBuckets.r1800Plus += 1
          }
          for (const tag of sub.problem.tags ?? []) {
            tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
          }
        }
      } else if (sub.verdict === "WRONG_ANSWER") {
        verdictBreakdown.wrongAnswer += 1
      } else if (sub.verdict === "TIME_LIMIT_EXCEEDED") {
        verdictBreakdown.timeLimit += 1
      } else if (sub.verdict) {
        verdictBreakdown.runtimeOrOther += 1
      }
    }

    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag, solved]) => ({ tag, solved }))

    const weakCoreTags = CORE_CF_TOPICS.filter(
      (topic) => (tagCounts.get(topic) ?? 0) < 3,
    )

    const recentContests = ratingChanges
      .slice(-5)
      .reverse()
      .map((c) => ({
        contestName: c.contestName,
        oldRating: c.oldRating,
        newRating: c.newRating,
        delta: c.newRating - c.oldRating,
        dateIso: new Date(c.ratingUpdateTimeSeconds * 1000).toISOString(),
      }))

    return {
      platform: "codeforces",
      handle: user.handle,
      status: "ok",
      rating: typeof user.rating === "number" ? user.rating : null,
      maxRating: typeof user.maxRating === "number" ? user.maxRating : null,
      rankTitle: user.rank ?? null,
      maxRankTitle: user.maxRank ?? null,
      problemsSolvedTotal: solvedKeys.size,
      problemsSolved7d: solved7d.size,
      problemsSolved30d: solved30d.size,
      recentContests,
      ratingBuckets,
      verdictBreakdown,
      topTags,
      weakCoreTags,
      avgSolvedRating:
        solvedRatingCount > 0
          ? Math.round(solvedRatingSum / solvedRatingCount)
          : null,
    }
  } catch (err) {
    return {
      platform: "codeforces",
      handle: clean,
      status: "error",
      error: err instanceof Error ? err.message : "Codeforces fetch failed",
      rating: null,
      maxRating: null,
      rankTitle: null,
      maxRankTitle: null,
      problemsSolvedTotal: 0,
      problemsSolved7d: 0,
      problemsSolved30d: 0,
      recentContests: [],
      ratingBuckets: {
        upTo1100: 0,
        r1200to1400: 0,
        r1500to1700: 0,
        r1800Plus: 0,
      },
      verdictBreakdown: {
        ok: 0,
        wrongAnswer: 0,
        timeLimit: 0,
        runtimeOrOther: 0,
      },
      topTags: [],
      weakCoreTags: [],
      avgSolvedRating: null,
    }
  }
}

export async function fetchLeetCodeProfile(
  handle: string | null | undefined,
): Promise<LeetCodeLiveSnapshot> {
  const clean = handle?.trim()
  if (!clean) {
    return {
      platform: "leetcode",
      handle: "",
      status: "not_linked",
      totalSolved: 0,
      easySolved: 0,
      mediumSolved: 0,
      hardSolved: 0,
      acceptanceRatePct: null,
      contestRating: null,
      contestsAttended: 0,
      globalRanking: null,
      topPercentage: null,
      topTags: [],
      weakAdvancedTags: [],
      topLanguages: [],
    }
  }

  try {
    const query = `
      query getUserProfile($username: String!) {
        matchedUser(username: $username) {
          username
          submitStatsGlobal {
            acSubmissionNum {
              difficulty
              count
              submissions
            }
          }
          tagProblemCounts {
            advanced { tagName problemsSolved }
            intermediate { tagName problemsSolved }
            fundamental { tagName problemsSolved }
          }
          languageProblemCount {
            languageName
            problemsSolved
          }
        }
        userContestRanking(username: $username) {
          attendedContestsCount
          rating
          globalRanking
          topPercentage
        }
      }
    `
    const res = await fetchWithTimeout(LEETCODE_GRAPHQL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: "https://leetcode.com",
        Referer: "https://leetcode.com/",
        "User-Agent": BROWSER_USER_AGENT,
      },
      body: JSON.stringify({ query, variables: { username: clean } }),
    })

    if (!res.ok) {
      throw new Error(`LeetCode HTTP ${res.status}`)
    }

    const json = (await res.json()) as {
      data?: {
        matchedUser?: {
          username: string
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{
              difficulty: string
              count: number
              submissions: number
            }>
          }
          tagProblemCounts?: {
            advanced?: Array<{ tagName: string; problemsSolved: number }>
            intermediate?: Array<{ tagName: string; problemsSolved: number }>
            fundamental?: Array<{ tagName: string; problemsSolved: number }>
          }
          languageProblemCount?: Array<{
            languageName: string
            problemsSolved: number
          }>
        } | null
        userContestRanking?: {
          attendedContestsCount?: number
          rating?: number
          globalRanking?: number
          topPercentage?: number
        } | null
      }
    }

    const matched = json.data?.matchedUser
    if (!matched) {
      throw new Error(`LeetCode handle "${clean}" not found`)
    }

    const acNums = matched.submitStatsGlobal?.acSubmissionNum ?? []
    const findDiff = (d: string) =>
      acNums.find((x) => x.difficulty.toLowerCase() === d.toLowerCase())

    const allStat = findDiff("All")
    const easySolved = findDiff("Easy")?.count ?? 0
    const mediumSolved = findDiff("Medium")?.count ?? 0
    const hardSolved = findDiff("Hard")?.count ?? 0
    const totalSolved = allStat?.count ?? easySolved + mediumSolved + hardSolved
    const totalSubmissions = allStat?.submissions ?? 0
    const acceptanceRatePct =
      totalSubmissions > 0
        ? Math.round((totalSolved / totalSubmissions) * 100)
        : null

    const combinedTags = [
      ...(matched.tagProblemCounts?.advanced ?? []).map((t) => ({
        tag: t.tagName,
        solved: t.problemsSolved,
        level: "advanced",
      })),
      ...(matched.tagProblemCounts?.intermediate ?? []).map((t) => ({
        tag: t.tagName,
        solved: t.problemsSolved,
        level: "intermediate",
      })),
      ...(matched.tagProblemCounts?.fundamental ?? []).map((t) => ({
        tag: t.tagName,
        solved: t.problemsSolved,
        level: "fundamental",
      })),
    ]

    const tagMap = new Map<string, number>()
    for (const item of combinedTags) {
      tagMap.set(item.tag, item.solved)
    }

    const topTags = combinedTags
      .sort((a, b) => b.solved - a.solved)
      .slice(0, 6)

    const weakAdvancedTags = CORE_LC_ADVANCED_TOPICS.filter(
      (topic) => (tagMap.get(topic) ?? 0) < 3,
    )

    const topLanguages = (matched.languageProblemCount ?? [])
      .map((l) => ({ language: l.languageName, solved: l.problemsSolved }))
      .sort((a, b) => b.solved - a.solved)
      .slice(0, 4)

    const contest = json.data?.userContestRanking
    return {
      platform: "leetcode",
      handle: matched.username,
      status: "ok",
      totalSolved,
      easySolved,
      mediumSolved,
      hardSolved,
      acceptanceRatePct,
      contestRating:
        typeof contest?.rating === "number"
          ? Math.round(contest.rating)
          : null,
      contestsAttended: contest?.attendedContestsCount ?? 0,
      globalRanking:
        typeof contest?.globalRanking === "number"
          ? contest.globalRanking
          : null,
      topPercentage:
        typeof contest?.topPercentage === "number"
          ? Math.round(contest.topPercentage * 10) / 10
          : null,
      topTags,
      weakAdvancedTags,
      topLanguages,
    }
  } catch (err) {
    return {
      platform: "leetcode",
      handle: clean,
      status: "error",
      error: err instanceof Error ? err.message : "LeetCode fetch failed",
      totalSolved: 0,
      easySolved: 0,
      mediumSolved: 0,
      hardSolved: 0,
      acceptanceRatePct: null,
      contestRating: null,
      contestsAttended: 0,
      globalRanking: null,
      topPercentage: null,
      topTags: [],
      weakAdvancedTags: [],
      topLanguages: [],
    }
  }
}

export async function fetchLeetCodeRecentAcceptedSlugs(
  handle: string | null | undefined,
): Promise<{ ok: boolean; slugs: Set<string>; error?: string }> {
  const clean = handle?.trim()
  if (!clean) {
    return { ok: false, slugs: new Set(), error: "No LeetCode handle linked." }
  }

  try {
    const query = `
      query recentAcSubmissions($username: String!, $limit: Int!) {
        recentAcSubmissionList(username: $username, limit: $limit) {
          titleSlug
          timestamp
        }
      }
    `
    const res = await fetchWithTimeout(LEETCODE_GRAPHQL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: "https://leetcode.com",
        Referer: "https://leetcode.com/",
        "User-Agent": BROWSER_USER_AGENT,
      },
      body: JSON.stringify({ query, variables: { username: clean, limit: 25 } }),
    })

    if (!res.ok) {
      throw new Error(`LeetCode HTTP ${res.status}`)
    }

    const json = (await res.json()) as {
      data?: {
        recentAcSubmissionList?: Array<{
          titleSlug?: string
          timestamp?: string
        }> | null
      }
    }

    const list = json.data?.recentAcSubmissionList ?? []
    const slugs = new Set(
      list
        .map((item) => item.titleSlug?.trim().toLowerCase())
        .filter((s): s is string => Boolean(s)),
    )
    return { ok: true, slugs }
  } catch (err) {
    return {
      ok: false,
      slugs: new Set(),
      error: err instanceof Error ? err.message : "LeetCode verification failed",
    }
  }
}

export async function fetchCodeChefProfile(
  handle: string | null | undefined,
): Promise<CodeChefLiveSnapshot> {
  const clean = handle?.trim()
  if (!clean) {
    return {
      platform: "codechef",
      handle: "",
      status: "not_linked",
      rating: null,
      maxRating: null,
      stars: null,
      division: null,
      globalRank: null,
      totalSolved: null,
    }
  }

  try {
    const res = await fetchWithTimeout(
      `${CODECHEF_USER_BASE}/${encodeURIComponent(clean)}`,
      {
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
      },
    )
    if (!res.ok) {
      throw new Error(`CodeChef HTTP ${res.status}`)
    }

    const html = await res.text()
    if (!html.includes("rating-number") && !html.includes("user-details")) {
      throw new Error(`CodeChef handle "${clean}" profile not parsed`)
    }

    const ratingRaw = html.match(/class="rating-number"[^>]*>\s*(\d+)/i)?.[1]
    const maxRaw = html.match(/Highest Rating\s*(\d+)/i)?.[1]
    const divRaw = html.match(
      /class="rating-header[\s\S]*?<div[^>]*>\s*\((Div\s*\d+)\)/i,
    )?.[1]
    const globalRankRaw = html.match(
      /Global Rank[\s\S]*?<strong[^>]*>\s*(\d+)\s*<\/strong>/i,
    )?.[1]
    const solvedRaw =
      html.match(/Total Problems Solved:\s*(\d+)/i)?.[1] ??
      html.match(/Fully Solved\s*\((\d+)\)/i)?.[1]

    const starBlock = html.match(/class="rating-star"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? ""
    const starEntities = (starBlock.match(/&#9733;|★/g) ?? []).length

    return {
      platform: "codechef",
      handle: clean,
      status: "ok",
      rating: ratingRaw ? Number(ratingRaw) : null,
      maxRating: maxRaw ? Number(maxRaw) : null,
      stars: starEntities > 0 ? starEntities : null,
      division: divRaw ? divRaw.trim() : null,
      globalRank: globalRankRaw ? Number(globalRankRaw) : null,
      totalSolved: solvedRaw ? Number(solvedRaw) : null,
    }
  } catch (err) {
    return {
      platform: "codechef",
      handle: clean,
      status: "error",
      error: err instanceof Error ? err.message : "CodeChef fetch failed",
      rating: null,
      maxRating: null,
      stars: null,
      division: null,
      globalRank: null,
      totalSolved: null,
    }
  }
}

export async function fetchGitHubProfile(
  handle: string | null | undefined,
): Promise<GitHubLiveSnapshot> {
  const clean = handle?.trim()
  if (!clean) {
    return {
      platform: "github",
      handle: "",
      status: "not_linked",
      publicRepos: 0,
      followers: 0,
      topLanguages: [],
      recentRepos: [],
    }
  }

  try {
    const enc = encodeURIComponent(clean)
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "AlgonautsOS/1.0",
    }
    const [userRes, reposRes] = await Promise.all([
      fetchWithTimeout(`${GITHUB_API_BASE}/${enc}`, { headers }),
      fetchWithTimeout(
        `${GITHUB_API_BASE}/${enc}/repos?sort=updated&per_page=8`,
        { headers },
      ).catch(() => null),
    ])

    if (!userRes.ok) {
      throw new Error(`GitHub HTTP ${userRes.status}`)
    }

    const userJson = (await userRes.json()) as {
      login: string
      public_repos?: number
      followers?: number
    }
    const reposJson =
      reposRes && reposRes.ok
        ? ((await reposRes.json()) as Array<{
            name: string
            language?: string | null
            stargazers_count?: number
            fork?: boolean
          }>)
        : []

    const langCounts = new Map<string, number>()
    for (const r of reposJson) {
      if (r.language) {
        langCounts.set(r.language, (langCounts.get(r.language) ?? 0) + 1)
      }
    }

    const topLanguages = Array.from(langCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([lang]) => lang)

    return {
      platform: "github",
      handle: userJson.login,
      status: "ok",
      publicRepos: userJson.public_repos ?? 0,
      followers: userJson.followers ?? 0,
      topLanguages,
      recentRepos: reposJson.slice(0, 4).map((r) => ({
        name: r.name,
        language: r.language ?? null,
        stars: r.stargazers_count ?? 0,
      })),
    }
  } catch (err) {
    return {
      platform: "github",
      handle: clean,
      status: "error",
      error: err instanceof Error ? err.message : "GitHub fetch failed",
      publicRepos: 0,
      followers: 0,
      topLanguages: [],
      recentRepos: [],
    }
  }
}

export async function fetchMemberCrossPlatformProfile(handles: {
  cfHandle: string | null | undefined
  leetcodeHandle: string | null | undefined
  codechefHandle: string | null | undefined
  githubHandle: string | null | undefined
}): Promise<MemberCrossPlatformReport> {
  const [codeforces, leetcode, codechef, github] = await Promise.all([
    fetchCodeforcesDeepProfile(handles.cfHandle),
    fetchLeetCodeProfile(handles.leetcodeHandle),
    fetchCodeChefProfile(handles.codechefHandle),
    fetchGitHubProfile(handles.githubHandle),
  ])

  return {
    fetchedAt: new Date().toISOString(),
    codeforces,
    leetcode,
    codechef,
    github,
  }
}
