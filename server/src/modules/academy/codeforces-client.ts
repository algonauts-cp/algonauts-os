const CF_API_BASE = "https://codeforces.com/api"
const CF_TIMEOUT_MS = 12_000
const CF_BATCH_SIZE = 40
const CF_MIN_DELAY_MS = 280

interface CodeforcesApiEnvelope<T> {
  status: "OK" | "FAILED"
  comment?: string
  result?: T
}

interface CfUserInfoRaw {
  handle: string
  rating?: number
  maxRating?: number
  rank?: string
  maxRank?: string
  lastOnlineTimeSeconds?: number
}

interface CfRatingChangeRaw {
  contestId: number
  contestName: string
  ratingUpdateTimeSeconds: number
  oldRating: number
  newRating: number
}

interface CfSubmissionRaw {
  id: number
  creationTimeSeconds: number
  verdict?: string
  problem: {
    contestId?: number
    problemsetName?: string
    index?: string
    name?: string
  }
}

interface CfStandingRowRaw {
  party: {
    members: Array<{ handle: string }>
    participantType?: string
  }
  rank: number
  problemResults: Array<{
    points?: number
    rejectedAttemptCount?: number
  }>
}

interface CfStandingsResponseRaw {
  contest: {
    id: number
    name: string
    phase?: string
  }
  problems?: Array<{
    contestId?: number
    index: string
    name: string
    rating?: number
    tags?: string[]
  }>
  rows: CfStandingRowRaw[]
}

export interface CfContestProblemItem {
  indexLabel: string
  title: string
  rating: number | null
  cfContestId: number | null
  cfProblemIndex: string
  problemUrl: string | null
  tags: string[]
}

export interface CfUserInfoItem {
  handle: string
  rating: number | null
  maxRating: number | null
  rankTitle: string | null
  maxRankTitle: string | null
  lastOnlineAt: Date | null
}

export interface CfHandleActivitySummary {
  handle: string
  ratingDelta30d: number
  recentRatedContests: number
  problemsSolvedTotal: number
  problemsSolved7d: number
  problemsSolved30d: number
  lastSubmissionAt: Date | null
}

export interface CfContestHandleStanding {
  handle: string
  participated: boolean
  problemsSolved: number
  upsolvedCount: number
  rank: number | null
  problemStates: Record<string, "SOLVED_LIVE" | "UPSOLVED" | "UNSOLVED">
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchCodeforcesApi<T>(
  endpoint: string,
  attempt = 0,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CF_TIMEOUT_MS)

  try {
    const res = await fetch(`${CF_API_BASE}/${endpoint}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    })

    let parsed: CodeforcesApiEnvelope<T> | null = null
    try {
      parsed = (await res.json()) as CodeforcesApiEnvelope<T>
    } catch {
      // Ignored if non-JSON error body.
    }

    if ((res.status === 429 || res.status === 503) && attempt < 1) {
      await sleep(750)
      return fetchCodeforcesApi<T>(endpoint, attempt + 1)
    }

    if (!res.ok || !parsed || parsed.status !== "OK" || parsed.result === undefined) {
      const comment =
        parsed?.comment ?? `Codeforces API HTTP ${res.status}`
      if (
        comment.toLowerCase().includes("call limit exceeded") &&
        attempt < 1
      ) {
        await sleep(900)
        return fetchCodeforcesApi<T>(endpoint, attempt + 1)
      }
      throw new Error(comment)
    }

    return parsed.result
  } finally {
    clearTimeout(timer)
  }
}

function mapUserInfo(raw: CfUserInfoRaw): CfUserInfoItem {
  return {
    handle: raw.handle,
    rating: typeof raw.rating === "number" ? raw.rating : null,
    maxRating: typeof raw.maxRating === "number" ? raw.maxRating : null,
    rankTitle: raw.rank?.trim() || null,
    maxRankTitle: raw.maxRank?.trim() || null,
    lastOnlineAt:
      typeof raw.lastOnlineTimeSeconds === "number"
        ? new Date(raw.lastOnlineTimeSeconds * 1000)
        : null,
  }
}

export async function fetchCodeforcesUserInfos(handles: string[]): Promise<{
  profilesByLowerHandle: Map<string, CfUserInfoItem>
  errorsByLowerHandle: Map<string, string>
}> {
  const uniqueHandles = Array.from(
    new Set(handles.map((h) => h.trim()).filter(Boolean)),
  )
  const profilesByLowerHandle = new Map<string, CfUserInfoItem>()
  const errorsByLowerHandle = new Map<string, string>()

  async function processChunk(chunk: string[]) {
    if (chunk.length === 0) {
      return
    }
    const query = encodeURIComponent(chunk.join(";"))
    try {
      const list = await fetchCodeforcesApi<CfUserInfoRaw[]>(
        `user.info?handles=${query}`,
      )
      for (const item of list) {
        profilesByLowerHandle.set(item.handle.toLowerCase(), mapUserInfo(item))
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Codeforces lookup failed"
      if (chunk.length > 1) {
        const mid = Math.ceil(chunk.length / 2)
        await sleep(CF_MIN_DELAY_MS)
        await processChunk(chunk.slice(0, mid))
        await sleep(CF_MIN_DELAY_MS)
        await processChunk(chunk.slice(mid))
      } else {
        errorsByLowerHandle.set(chunk[0].toLowerCase(), message)
      }
    }
  }

  for (let i = 0; i < uniqueHandles.length; i += CF_BATCH_SIZE) {
    if (i > 0) {
      await sleep(CF_MIN_DELAY_MS)
    }
    await processChunk(uniqueHandles.slice(i, i + CF_BATCH_SIZE))
  }

  return { profilesByLowerHandle, errorsByLowerHandle }
}

export async function fetchCodeforcesHandleActivity(
  handle: string,
): Promise<CfHandleActivitySummary> {
  const encodedHandle = encodeURIComponent(handle.trim())
  const nowSec = Math.floor(Date.now() / 1000)
  const sevenDaysAgoSec = nowSec - 7 * 24 * 3600
  const thirtyDaysAgoSec = nowSec - 30 * 24 * 3600

  const [ratingChanges, submissions] = await Promise.all([
    fetchCodeforcesApi<CfRatingChangeRaw[]>(
      `user.rating?handle=${encodedHandle}`,
    ).catch((err) => {
      const msg = err instanceof Error ? err.message : ""
      if (msg.toLowerCase().includes("not found")) {
        throw err
      }
      return [] as CfRatingChangeRaw[]
    }),
    fetchCodeforcesApi<CfSubmissionRaw[]>(
      `user.status?handle=${encodedHandle}&from=1&count=500`,
    ),
  ])

  let ratingDelta30d = 0
  let recentRatedContests = 0
  for (const item of ratingChanges) {
    if (item.ratingUpdateTimeSeconds >= thirtyDaysAgoSec) {
      recentRatedContests += 1
      ratingDelta30d += item.newRating - item.oldRating
    }
  }

  const solvedTotal = new Set<string>()
  const solved7d = new Set<string>()
  const solved30d = new Set<string>()
  let latestSubmissionSec: number | null = null

  for (const sub of submissions) {
    if (
      latestSubmissionSec === null ||
      sub.creationTimeSeconds > latestSubmissionSec
    ) {
      latestSubmissionSec = sub.creationTimeSeconds
    }
    if (sub.verdict !== "OK") {
      continue
    }
    const key = [
      sub.problem.contestId ?? sub.problem.problemsetName ?? "cf",
      sub.problem.index ?? "",
      sub.problem.name ?? "",
    ].join(":")

    solvedTotal.add(key)
    if (sub.creationTimeSeconds >= thirtyDaysAgoSec) {
      solved30d.add(key)
    }
    if (sub.creationTimeSeconds >= sevenDaysAgoSec) {
      solved7d.add(key)
    }
  }

  return {
    handle: handle.trim(),
    ratingDelta30d,
    recentRatedContests,
    problemsSolvedTotal: solvedTotal.size,
    problemsSolved7d: solved7d.size,
    problemsSolved30d: solved30d.size,
    lastSubmissionAt:
      latestSubmissionSec !== null ? new Date(latestSubmissionSec * 1000) : null,
  }
}

export async function fetchCodeforcesContestStandings(params: {
  externalContestId: string
  handles: string[]
}): Promise<{
  contestName: string | null
  problems: CfContestProblemItem[]
  standingsByLowerHandle: Map<string, CfContestHandleStanding>
  errorsByLowerHandle: Map<string, string>
}> {
  const uniqueHandles = Array.from(
    new Set(params.handles.map((h) => h.trim()).filter(Boolean)),
  )
  const standingsByLowerHandle = new Map<string, CfContestHandleStanding>()
  const errorsByLowerHandle = new Map<string, string>()
  let contestName: string | null = null
  let problems: CfContestProblemItem[] = []

  function recordProblems(
    rawProblems: CfStandingsResponseRaw["problems"] | undefined,
  ) {
    if (!rawProblems || rawProblems.length === 0 || problems.length > 0) {
      return
    }
    const fallbackContestId = Number(params.externalContestId.trim())
    problems = rawProblems.map((p) => {
      const cId =
        typeof p.contestId === "number" && Number.isFinite(p.contestId)
          ? p.contestId
          : Number.isFinite(fallbackContestId)
            ? fallbackContestId
            : null
      const idx = p.index.trim().toUpperCase()
      return {
        indexLabel: idx,
        title: p.name.trim(),
        rating: typeof p.rating === "number" ? p.rating : null,
        cfContestId: cId,
        cfProblemIndex: idx,
        problemUrl:
          cId !== null
            ? `https://codeforces.com/contest/${cId}/problem/${encodeURIComponent(idx)}`
            : null,
        tags: Array.isArray(p.tags)
          ? p.tags.filter((t): t is string => typeof t === "string")
          : [],
      }
    })
  }

  function recordRows(rows: CfStandingRowRaw[]) {
    for (const row of rows) {
      const solvedInRow = row.problemResults.filter(
        (pr) => (pr.points ?? 0) > 0,
      ).length
      const pType = row.party.participantType ?? "CONTESTANT"
      const isOfficialOrUnofficialRated =
        pType === "CONTESTANT" || pType === "OUT_OF_COMPETITION"

      for (const member of row.party.members) {
        const lower = member.handle.toLowerCase()
        const existing = standingsByLowerHandle.get(lower) ?? {
          handle: member.handle,
          participated: false,
          problemsSolved: 0,
          upsolvedCount: 0,
          rank: null,
          problemStates: {},
        }

        if (isOfficialOrUnofficialRated) {
          existing.participated = true
          existing.problemsSolved = Math.max(existing.problemsSolved, solvedInRow)
          if (row.rank > 0) {
            existing.rank =
              existing.rank === null ? row.rank : Math.min(existing.rank, row.rank)
          }
          row.problemResults.forEach((pr, idx) => {
            const pMeta = problems[idx]
            if (!pMeta) return
            if ((pr.points ?? 0) > 0) {
              existing.problemStates[pMeta.indexLabel] = "SOLVED_LIVE"
            } else if (!existing.problemStates[pMeta.indexLabel]) {
              existing.problemStates[pMeta.indexLabel] = "UNSOLVED"
            }
          })
        } else if (pType === "PRACTICE" || pType === "VIRTUAL") {
          existing.upsolvedCount += solvedInRow
          row.problemResults.forEach((pr, idx) => {
            const pMeta = problems[idx]
            if (!pMeta) return
            if (
              (pr.points ?? 0) > 0 &&
              existing.problemStates[pMeta.indexLabel] !== "SOLVED_LIVE"
            ) {
              existing.problemStates[pMeta.indexLabel] = "UPSOLVED"
            } else if (!existing.problemStates[pMeta.indexLabel]) {
              existing.problemStates[pMeta.indexLabel] = "UNSOLVED"
            }
          })
        }

        standingsByLowerHandle.set(lower, existing)
      }
    }
  }

  async function processChunk(chunk: string[]) {
    if (chunk.length === 0) {
      return
    }
    const endpoint =
      `contest.standings?contestId=${encodeURIComponent(params.externalContestId.trim())}` +
      `&handles=${encodeURIComponent(chunk.join(";"))}&showUnofficial=true`
    try {
      const result = await fetchCodeforcesApi<CfStandingsResponseRaw>(endpoint)
      if (!contestName && result.contest?.name) {
        contestName = result.contest.name
      }
      recordProblems(result.problems)
      recordRows(result.rows ?? [])
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Codeforces standings failed"
      if (
        message.toLowerCase().includes("contest with id") ||
        message.toLowerCase().includes("not started")
      ) {
        throw new Error(message, { cause: error })
      }
      if (chunk.length > 1) {
        const mid = Math.ceil(chunk.length / 2)
        await sleep(CF_MIN_DELAY_MS)
        await processChunk(chunk.slice(0, mid))
        await sleep(CF_MIN_DELAY_MS)
        await processChunk(chunk.slice(mid))
      } else {
        errorsByLowerHandle.set(chunk[0].toLowerCase(), message)
      }
    }
  }

  for (let i = 0; i < uniqueHandles.length; i += CF_BATCH_SIZE) {
    if (i > 0) {
      await sleep(CF_MIN_DELAY_MS)
    }
    await processChunk(uniqueHandles.slice(i, i + CF_BATCH_SIZE))
  }

  return { contestName, problems, standingsByLowerHandle, errorsByLowerHandle }
}

export async function fetchCodeforcesAcceptedSubmissions(
  handle: string,
): Promise<{
  solvedCodes: Set<string>
  latestAcceptedAtSecByCode: Map<string, number>
}> {
  const cleanHandle = handle.trim()
  if (!cleanHandle) {
    return {
      solvedCodes: new Set(),
      latestAcceptedAtSecByCode: new Map(),
    }
  }

  const submissions = await fetchCodeforcesApi<CfSubmissionRaw[]>(
    `user.status?handle=${encodeURIComponent(cleanHandle)}&from=1&count=2500`,
  )

  const solvedCodes = new Set<string>()
  const latestAcceptedAtSecByCode = new Map<string, number>()

  for (const sub of submissions) {
    if (sub.verdict !== "OK") {
      continue
    }
    const contestId = sub.problem.contestId
    const index = sub.problem.index?.trim()
    if (!contestId || !index) {
      continue
    }
    const code = `${contestId}${index}`.toUpperCase()
    solvedCodes.add(code)
    const prev = latestAcceptedAtSecByCode.get(code)
    if (prev === undefined || sub.creationTimeSeconds > prev) {
      latestAcceptedAtSecByCode.set(code, sub.creationTimeSeconds)
    }
  }

  return { solvedCodes, latestAcceptedAtSecByCode }
}

export function normalizeAtCoderProblemCode(raw: string): string {
  const clean = raw.trim().toLowerCase()
  const urlMatch = clean.match(/atcoder\.jp\/contests\/[^/]+\/tasks\/([a-z0-9_]+)/i)
  if (urlMatch) {
    return urlMatch[1].toLowerCase()
  }
  return clean.replace(/[^a-z0-9_]/g, "")
}

interface KenkooooSubmissionRaw {
  problem_id?: string
  result?: string
}

/**
 * Fetch accepted problem IDs from the public AtCoder Problems (kenkoooo) submissions API.
 */
export async function fetchAtCoderAcceptedProblems(handle: string): Promise<{
  solvedCodes: Set<string>
  error?: string
}> {
  const cleanHandle = handle.trim()
  if (!cleanHandle) {
    return { solvedCodes: new Set() }
  }
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), CF_TIMEOUT_MS)
    try {
      const url = `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(cleanHandle)}&from_second=0`
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "AlgonautsOS/1.0",
        },
        signal: controller.signal,
      })
      if (!res.ok) {
        return {
          solvedCodes: new Set(),
          error: `AtCoder API returned HTTP ${res.status}`,
        }
      }
      const rows = (await res.json()) as KenkooooSubmissionRaw[]
      const solvedCodes = new Set<string>()
      for (const row of rows) {
        if (row.result === "AC" && row.problem_id) {
          solvedCodes.add(row.problem_id.trim().toLowerCase())
        }
      }
      return { solvedCodes }
    } finally {
      clearTimeout(timeout)
    }
  } catch (err) {
    return {
      solvedCodes: new Set(),
      error:
        err instanceof Error ? err.message : "AtCoder verification timed out.",
    }
  }
}
