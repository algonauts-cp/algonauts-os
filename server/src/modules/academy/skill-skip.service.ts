import { z } from "zod"
import {
  type Prisma,
  SkillNodeProgressStatus,
  SkillSkipAttemptStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { isPrismaUniqueConstraintError } from "../../lib/route-helpers.js"
import type { AuthUser } from "../auth/auth.service.js"
import { fetchCodeforcesAcceptedSubmissions } from "./codeforces-client.js"
import {
  assertCurriculumManager,
  canManageCurriculum,
  ensureDefaultSkillTreeSeeded,
  ensureDefaultSkipContentSeeded,
  getAcademySkillTree,
  isHttpUrl,
  normalizeCfProblemCode,
} from "./skill-tree.service.js"

const SKIP_DURATION_MINUTES = 35
const SKIP_COOLDOWN_MS = 24 * 60 * 60 * 1000
const SKIP_MAX_MCQS = 5

const skipQuestionInputSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    prompt: z.string().trim().min(3).max(1200),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(5),
    correctIndex: z.number().int().min(0),
    explanation: z.string().trim().max(600).optional().nullable(),
  })
  .refine(
    (q) => q.correctIndex < q.options.length,
    "Correct option index is out of range for provided options.",
  )

const skipChallengeInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(160),
  externalId: z.string().trim().min(2).max(60),
  url: z.string().trim().max(500).optional().nullable(),
  difficulty: z.string().trim().max(40).optional().nullable(),
})

export const saveSkipConfigSchema = z.object({
  questions: z.array(skipQuestionInputSchema).max(20),
  challenges: z.array(skipChallengeInputSchema).max(10),
})

export const submitSkipTestSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1),
        selectedIndex: z.number().int().min(0).max(4),
      }),
    )
    .max(25),
})

function resolveCfChallengeUrl(externalId: string, rawUrl?: string | null) {
  const cleanUrl = rawUrl?.trim() || ""
  if (cleanUrl) {
    if (!isHttpUrl(cleanUrl)) {
      throw new HttpError(
        400,
        "Challenge problem URL must start with http:// or https://.",
      )
    }
    return cleanUrl
  }
  const code = normalizeCfProblemCode(externalId)
  const m = code.match(/^(\d+)([A-Z]\d*)$/)
  return m
    ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
    : "https://codeforces.com/problemset"
}

function parseStringArrayJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((v): v is string => typeof v === "string")
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}

function requiredMcqPassCount(total: number): number {
  if (total <= 0) return 0
  if (total === 1) return 1
  return Math.max(1, Math.ceil(total * 0.65))
}

type SkipAttemptClient = Pick<
  Prisma.TransactionClient,
  "skillSkipAttempt"
>

async function expireStaleActiveAttempts(
  userId: string,
  nodeId: string,
  db: SkipAttemptClient = requirePrismaClient(),
) {
  const now = new Date()
  const active = await db.skillSkipAttempt.findMany({
    where: {
      userId,
      nodeId,
      status: SkillSkipAttemptStatus.ACTIVE,
    },
    orderBy: [{ startedAt: "desc" }],
  })

  for (const att of active) {
    if (att.expiresAt <= now) {
      await db.skillSkipAttempt.update({
        where: { id: att.id },
        data: {
          status: SkillSkipAttemptStatus.FAILED,
          submittedAt: att.expiresAt,
          cooldownUntil: new Date(att.expiresAt.getTime() + SKIP_COOLDOWN_MS),
          failureReason:
            "Time window expired before submission (24h retry cooldown applied).",
        },
      })
    }
  }
}

/** Faculty/Admin: load authored MCQs (with answers) & alternate CF challenge problems for a node. */
export async function getSkipConfigForEditor(params: {
  actor: AuthUser
  nodeId: string
}) {
  assertCurriculumManager(params.actor)
  await ensureDefaultSkillTreeSeeded()
  await ensureDefaultSkipContentSeeded()
  const prisma = requirePrismaClient()

  const node = await prisma.skillNode.findUnique({
    where: { id: params.nodeId },
    select: { id: true, title: true, slug: true },
  })
  if (!node) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }

  const [questions, challenges] = await Promise.all([
    prisma.skillSkipQuestion.findMany({
      where: { nodeId: node.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.skillSkipChallengeProblem.findMany({
      where: { nodeId: node.id },
      orderBy: [{ createdAt: "asc" }],
    }),
  ])

  return {
    node,
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: parseStringArrayJson(q.options),
      correctIndex: q.correctIndex,
      explanation: q.explanation ?? "",
    })),
    challenges: challenges.map((ch) => ({
      id: ch.id,
      title: ch.title,
      externalId: ch.externalId,
      url: ch.url,
      difficulty: ch.difficulty ?? "",
    })),
  }
}

/** Faculty/Admin: atomically save MCQs and alternate Codeforces challenge problems for a topic node. */
export async function saveSkipConfigForEditor(params: {
  actor: AuthUser
  nodeId: string
  input: z.infer<typeof saveSkipConfigSchema>
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  const node = await prisma.skillNode.findUnique({
    where: { id: params.nodeId },
    select: { id: true, title: true },
  })
  if (!node) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }

  const normalizedQuestions = params.input.questions.map((q, idx) => ({
    id: q.id,
    prompt: q.prompt.trim(),
    options: q.options.map((o) => o.trim()),
    correctIndex: q.correctIndex,
    explanation: q.explanation?.trim() || null,
    sortOrder: idx,
  }))

  const normalizedChallenges = params.input.challenges.map((ch) => {
    const code = normalizeCfProblemCode(ch.externalId)
    if (!code) {
      throw new HttpError(400, `Invalid Codeforces code for "${ch.title}".`)
    }
    return {
      id: ch.id,
      title: ch.title.trim(),
      externalId: code,
      url: resolveCfChallengeUrl(code, ch.url),
      difficulty: ch.difficulty?.trim() || null,
    }
  })

  await prisma.$transaction(async (tx) => {
    await tx.skillSkipQuestion.deleteMany({
      where: { nodeId: node.id },
    })
    if (normalizedQuestions.length > 0) {
      await tx.skillSkipQuestion.createMany({
        data: normalizedQuestions.map((q) => ({
          nodeId: node.id,
          prompt: q.prompt,
          options: q.options as unknown as Prisma.InputJsonValue,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          sortOrder: q.sortOrder,
        })),
      })
    }

    const existingChallenges = await tx.skillSkipChallengeProblem.findMany({
      where: { nodeId: node.id },
      select: { id: true },
    })
    const existingChallengeIds = new Set(existingChallenges.map((c) => c.id))
    const retainedIds = normalizedChallenges
      .map((c) => c.id)
      .filter((id): id is string => Boolean(id && existingChallengeIds.has(id)))

    await tx.skillSkipChallengeProblem.deleteMany({
      where: {
        nodeId: node.id,
        ...(retainedIds.length > 0 ? { id: { notIn: retainedIds } } : {}),
      },
    })

    for (const ch of normalizedChallenges) {
      if (ch.id && existingChallengeIds.has(ch.id)) {
        await tx.skillSkipChallengeProblem.update({
          where: { id: ch.id },
          data: {
            title: ch.title,
            externalId: ch.externalId,
            url: ch.url,
            difficulty: ch.difficulty,
          },
        })
      } else {
        await tx.skillSkipChallengeProblem.create({
          data: {
            nodeId: node.id,
            title: ch.title,
            externalId: ch.externalId,
            url: ch.url,
            difficulty: ch.difficulty,
          },
        })
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_SKIP_CONFIG_UPDATED",
        metadata: {
          nodeId: node.id,
          questionCount: normalizedQuestions.length,
          challengeCount: normalizedChallenges.length,
        },
      },
    })
  })

  return getSkipConfigForEditor({ actor: params.actor, nodeId: node.id })
}

/** Load member's sanitized Skip Test state (active attempt questions without answers, cooldown, last result). */
export async function getSkipTestStateForMember(params: {
  actor: AuthUser
  nodeId: string
}) {
  await ensureDefaultSkillTreeSeeded()
  await ensureDefaultSkipContentSeeded()
  const prisma = requirePrismaClient()

  const node = await prisma.skillNode.findUnique({
    where: { id: params.nodeId },
    select: {
      id: true,
      title: true,
      category: true,
      summary: true,
      isPublished: true,
    },
  })
  if (!node || (!node.isPublished && !canManageCurriculum(params.actor))) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }

  await expireStaleActiveAttempts(params.actor.id, node.id)

  const [questions, challenges, attempts] = await Promise.all([
    prisma.skillSkipQuestion.findMany({
      where: { nodeId: node.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.skillSkipChallengeProblem.findMany({
      where: { nodeId: node.id },
      orderBy: [{ createdAt: "asc" }],
    }),
    prisma.skillSkipAttempt.findMany({
      where: { userId: params.actor.id, nodeId: node.id },
      orderBy: [{ startedAt: "desc" }],
    }),
  ])

  const now = new Date()
  const active = attempts.find(
    (a) => a.status === SkillSkipAttemptStatus.ACTIVE && a.expiresAt > now,
  )
  const cooldownAttempt = attempts.find(
    (a) => a.cooldownUntil && a.cooldownUntil > now,
  )
  const lastFinalized = attempts.find(
    (a) => a.status !== SkillSkipAttemptStatus.ACTIVE,
  )

  const questionById = new Map(questions.map((q) => [q.id, q]))
  const orderedQuestionIds = active
    ? parseStringArrayJson(active.questionOrderIds)
    : []
  const activeQuestions = orderedQuestionIds
    .map((id) => questionById.get(id))
    .filter((q): q is NonNullable<typeof q> => Boolean(q))
    .map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: parseStringArrayJson(q.options),
    }))

  return {
    node: {
      id: node.id,
      title: node.title,
      category: node.category,
      summary: node.summary,
    },
    durationMinutes: SKIP_DURATION_MINUTES,
    cfHandle: params.actor.cfHandle,
    questionPoolCount: questions.length,
    challengePoolCount: challenges.length,
    available: challenges.length > 0,
    cooldownUntil: cooldownAttempt?.cooldownUntil
      ? cooldownAttempt.cooldownUntil.toISOString()
      : null,
    activeAttempt: active
      ? {
          id: active.id,
          startedAt: active.startedAt.toISOString(),
          expiresAt: active.expiresAt.toISOString(),
          durationMinutes: active.durationMinutes,
          challenge: {
            externalId: active.challengeExternalId ?? "",
            title: active.challengeTitle ?? "Codeforces Challenge",
            url: active.challengeUrl ?? "https://codeforces.com/problemset",
          },
          questions: activeQuestions,
          requiredMcqScore: requiredMcqPassCount(activeQuestions.length),
        }
      : null,
    lastAttempt: lastFinalized
      ? {
          id: lastFinalized.id,
          status: lastFinalized.status,
          mcqScore: lastFinalized.mcqScore ?? 0,
          mcqTotal: lastFinalized.mcqTotal ?? 0,
          cfVerified: lastFinalized.cfVerified,
          failureReason: lastFinalized.failureReason,
          submittedAt: lastFinalized.submittedAt
            ? lastFinalized.submittedAt.toISOString()
            : null,
          cooldownUntil: lastFinalized.cooldownUntil
            ? lastFinalized.cooldownUntil.toISOString()
            : null,
        }
      : null,
  }
}

/** Start (or resume) a timed Hybrid Skip-Topic Test with randomized MCQs + 1 alternate CF problem. */
export async function startSkipTest(params: {
  actor: AuthUser
  nodeId: string
}) {
  if (!params.actor.cfHandle?.trim()) {
    throw new HttpError(
      400,
      "Link your Codeforces handle under My Profile before starting a Skip-Topic Test.",
    )
  }

  const tree = await getAcademySkillTree(params.actor)
  const nodeState = tree.nodes.find((n) => n.id === params.nodeId)
  if (!nodeState) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }
  if (nodeState.status === SkillNodeProgressStatus.LOCKED) {
    throw new HttpError(
      409,
      `Unlock "${nodeState.title}" by mastering prerequisite topics before taking its Skip Test.`,
    )
  }
  if (
    nodeState.status === SkillNodeProgressStatus.COMPLETED ||
    nodeState.status === SkillNodeProgressStatus.SKIPPED_BY_TEST
  ) {
    throw new HttpError(
      400,
      `You have already mastered or bypassed "${nodeState.title}".`,
    )
  }

  const prisma = requirePrismaClient()
  const [questions, challenges] = await Promise.all([
    prisma.skillSkipQuestion.findMany({
      where: { nodeId: nodeState.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.skillSkipChallengeProblem.findMany({
      where: { nodeId: nodeState.id },
      orderBy: [{ createdAt: "asc" }],
    }),
  ])

  if (challenges.length === 0) {
    throw new HttpError(
      400,
      "No alternate Codeforces challenge problem is configured for this topic yet.",
    )
  }

  await prisma.$transaction(async (tx) => {
    // Serialize concurrent skip-test starts for the same member so cooldown and active uniqueness are atomic.
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${params.actor.id} FOR UPDATE`
    }

    await expireStaleActiveAttempts(params.actor.id, nodeState.id, tx)
    const now = new Date()

    const existingAttempts = await tx.skillSkipAttempt.findMany({
      where: { userId: params.actor.id, nodeId: nodeState.id },
      orderBy: [{ startedAt: "desc" }],
    })

    const unexpiredActive = existingAttempts.find(
      (a) => a.status === SkillSkipAttemptStatus.ACTIVE && a.expiresAt > now,
    )
    if (unexpiredActive) {
      return
    }

    const activeCooldown = existingAttempts.find(
      (a) => a.cooldownUntil && a.cooldownUntil > now,
    )
    if (activeCooldown?.cooldownUntil) {
      throw new HttpError(
        429,
        `Retry cooldown active until ${activeCooldown.cooldownUntil.toISOString()}.`,
      )
    }

    const selectedChallenge =
      challenges[Math.floor(Math.random() * challenges.length)]
    const chosenQuestions = shuffleArray(questions).slice(0, SKIP_MAX_MCQS)
    const startedAt = now
    const expiresAt = new Date(
      startedAt.getTime() + SKIP_DURATION_MINUTES * 60_000,
    )

    let createdId: string
    try {
      const created = await tx.skillSkipAttempt.create({
        data: {
          userId: params.actor.id,
          nodeId: nodeState.id,
          status: SkillSkipAttemptStatus.ACTIVE,
          challengeProblemId: selectedChallenge.id,
          challengeExternalId: selectedChallenge.externalId,
          challengeTitle: selectedChallenge.title,
          challengeUrl: selectedChallenge.url,
          questionOrderIds: chosenQuestions.map(
            (q) => q.id,
          ) as unknown as Prisma.InputJsonValue,
          mcqTotal: chosenQuestions.length,
          durationMinutes: SKIP_DURATION_MINUTES,
          startedAt,
          expiresAt,
        },
      })
      createdId = created.id
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new HttpError(
          409,
          "An active Skip-Topic attempt is already in progress.",
        )
      }
      throw error
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_SKIP_TEST_STARTED",
        metadata: {
          attemptId: createdId,
          nodeId: nodeState.id,
          challengeExternalId: selectedChallenge.externalId,
        },
      },
    })
  })

  return getSkipTestStateForMember(params)
}

async function evaluateAttemptCodeforcesAc(params: {
  cfHandle: string
  challengeExternalId: string
  startedAt: Date
}) {
  const cfStatus = await fetchCodeforcesAcceptedSubmissions(params.cfHandle)
  const targetCode = normalizeCfProblemCode(params.challengeExternalId)
  const startedAtSec = Math.floor(params.startedAt.getTime() / 1000)
  const latestAcceptedSec = cfStatus.latestAcceptedAtSecByCode.get(targetCode)

  const cfVerified =
    latestAcceptedSec !== undefined && latestAcceptedSec >= startedAtSec
  const olderSolveDetected =
    latestAcceptedSec !== undefined && latestAcceptedSec < startedAtSec

  return {
    cfVerified,
    olderSolveDetected,
    startedAtSec,
    latestAcceptedSec: latestAcceptedSec ?? null,
    targetCode,
  }
}

/** Check whether an accepted Codeforces submission has landed AFTER attempt.startedAt (without finalizing MCQs). */
export async function checkSkipTestCodeforcesProgress(params: {
  actor: AuthUser
  attemptId: string
}) {
  const prisma = requirePrismaClient()
  const attempt = await prisma.skillSkipAttempt.findUnique({
    where: { id: params.attemptId },
  })
  if (!attempt) {
    throw new HttpError(404, "Skip test attempt not found.")
  }
  if (attempt.userId !== params.actor.id) {
    throw new HttpError(403, "You cannot inspect another member's skip test.")
  }
  if (attempt.status !== SkillSkipAttemptStatus.ACTIVE) {
    throw new HttpError(409, "This skip test attempt has already concluded.")
  }

  const cfHandle = params.actor.cfHandle?.trim()
  if (!cfHandle) {
    throw new HttpError(400, "No Codeforces handle linked on your profile.")
  }

  if (attempt.expiresAt <= new Date()) {
    await expireStaleActiveAttempts(params.actor.id, attempt.nodeId)
    throw new HttpError(
      409,
      "Skip test timer expired (24-hour retry cooldown applied).",
    )
  }

  const evalRes = await evaluateAttemptCodeforcesAc({
    cfHandle,
    challengeExternalId: attempt.challengeExternalId ?? "",
    startedAt: attempt.startedAt,
  })

  return {
    cfVerified: evalRes.cfVerified,
    olderSolveDetected: evalRes.olderSolveDetected,
    challengeExternalId: evalRes.targetCode,
    startedAtSec: evalRes.startedAtSec,
    latestSubmissionSec: evalRes.latestAcceptedSec,
    message: evalRes.cfVerified
      ? `Verified fresh Codeforces AC on ${evalRes.targetCode} submitted after test start!`
      : evalRes.olderSolveDetected
        ? `Found an older Codeforces AC on ${evalRes.targetCode} from before you started this test. Submit a fresh AC on Codeforces now to satisfy anti-copy verification.`
        : `No accepted submission found yet on ${evalRes.targetCode} for handle "${cfHandle}".`,
  }
}

/** Finalize skip test: grade MCQs + verify fresh Codeforces AC after startedAt; grant SKIPPED_BY_TEST or set 24h cooldown. */
export async function submitSkipTest(params: {
  actor: AuthUser
  attemptId: string
  input: z.infer<typeof submitSkipTestSchema>
}) {
  const prisma = requirePrismaClient()
  const attempt = await prisma.skillSkipAttempt.findUnique({
    where: { id: params.attemptId },
  })
  if (!attempt) {
    throw new HttpError(404, "Skip test attempt not found.")
  }
  if (attempt.userId !== params.actor.id) {
    throw new HttpError(403, "You cannot submit another member's skip test.")
  }
  if (attempt.status !== SkillSkipAttemptStatus.ACTIVE) {
    throw new HttpError(409, "This skip test attempt has already been graded.")
  }

  const cfHandle = params.actor.cfHandle?.trim()
  if (!cfHandle) {
    throw new HttpError(400, "No Codeforces handle linked on your profile.")
  }

  const now = new Date()
  const expired = now > attempt.expiresAt
  const orderedIds = parseStringArrayJson(attempt.questionOrderIds)

  const questions =
    orderedIds.length > 0
      ? await prisma.skillSkipQuestion.findMany({
          where: { id: { in: orderedIds } },
        })
      : []

  const answerByQuestionId = new Map(
    params.input.answers.map((a) => [a.questionId, a.selectedIndex]),
  )
  const questionById = new Map(questions.map((q) => [q.id, q]))

  let mcqScore = 0
  const review = orderedIds
    .map((qid) => questionById.get(qid))
    .filter((q): q is NonNullable<typeof q> => Boolean(q))
    .map((q) => {
      const selectedIndex = answerByQuestionId.get(q.id) ?? null
      const isCorrect =
        selectedIndex !== null && selectedIndex === q.correctIndex
      if (isCorrect) mcqScore += 1
      return {
        questionId: q.id,
        prompt: q.prompt,
        options: parseStringArrayJson(q.options),
        selectedIndex,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation ?? "",
      }
    })

  const mcqTotal = review.length
  if (orderedIds.length > 0 && mcqTotal === 0) {
    throw new HttpError(
      409,
      "Skip test questions were revised by an instructor during this attempt. Refresh and start a new attempt.",
    )
  }
  const requiredMcqs = requiredMcqPassCount(mcqTotal)

  let cfVerified = false
  let olderSolveDetected = false
  let cfFetchError: string | null = null
  if (!expired) {
    try {
      const cfEval = await evaluateAttemptCodeforcesAc({
        cfHandle,
        challengeExternalId: attempt.challengeExternalId ?? "",
        startedAt: attempt.startedAt,
      })
      cfVerified = cfEval.cfVerified
      olderSolveDetected = cfEval.olderSolveDetected
    } catch (err) {
      cfFetchError =
        err instanceof Error ? err.message : "Codeforces check failed."
    }
  }

  const passed =
    !expired &&
    cfVerified &&
    (orderedIds.length === 0 || (mcqTotal > 0 && mcqScore >= requiredMcqs))

  let failureReason: string | null = null
  if (!passed) {
    const reasons: string[] = []
    if (expired) {
      reasons.push("Time limit expired before submission")
    }
    if (mcqTotal > 0 && mcqScore < requiredMcqs) {
      reasons.push(
        `MCQ score ${mcqScore}/${mcqTotal} (required ${requiredMcqs}/${mcqTotal})`,
      )
    }
    if (!expired && !cfVerified) {
      reasons.push(
        cfFetchError
          ? `Codeforces check failed: ${cfFetchError}`
          : olderSolveDetected
            ? `Codeforces AC on ${attempt.challengeExternalId} predates test start time`
            : `No accepted Codeforces submission found after test start for ${attempt.challengeExternalId}`,
      )
    }
    failureReason = `${reasons.join("; ")}. Retry unlocks in 24 hours.`
  }

  const nextStatus = passed
    ? SkillSkipAttemptStatus.PASSED
    : SkillSkipAttemptStatus.FAILED
  const cooldownUntil = passed
    ? null
    : new Date(now.getTime() + SKIP_COOLDOWN_MS)

  const updatedAttempt = await prisma.$transaction(async (tx) => {
    // Lock attempt row to serialize concurrent submit calls for the same active attempt.
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "SkillSkipAttempt" WHERE id = ${attempt.id} FOR UPDATE`
    }

    const latestAttempt = await tx.skillSkipAttempt.findUnique({
      where: { id: attempt.id },
    })
    if (!latestAttempt || latestAttempt.status !== SkillSkipAttemptStatus.ACTIVE) {
      throw new HttpError(409, "This skip test attempt has already been graded.")
    }

    const saved = await tx.skillSkipAttempt.update({
      where: { id: attempt.id },
      data: {
        status: nextStatus,
        mcqAnswers: params.input.answers as unknown as Prisma.InputJsonValue,
        mcqScore,
        mcqTotal,
        cfVerified,
        submittedAt: now,
        cooldownUntil,
        failureReason,
      },
    })

    if (passed) {
      await tx.memberSkillNodeProgress.upsert({
        where: {
          userId_nodeId: {
            userId: params.actor.id,
            nodeId: attempt.nodeId,
          },
        },
        create: {
          userId: params.actor.id,
          nodeId: attempt.nodeId,
          status: SkillNodeProgressStatus.SKIPPED_BY_TEST,
          skippedAt: now,
        },
        update: {
          status: SkillNodeProgressStatus.SKIPPED_BY_TEST,
          skippedAt: now,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: passed ? "SKILL_SKIP_TEST_PASSED" : "SKILL_SKIP_TEST_FAILED",
        metadata: {
          attemptId: saved.id,
          nodeId: attempt.nodeId,
          mcqScore,
          mcqTotal,
          cfVerified,
        },
      },
    })

    return saved
  })

  const tree = await getAcademySkillTree(params.actor)

  return {
    passed,
    attempt: {
      id: updatedAttempt.id,
      status: updatedAttempt.status,
      mcqScore,
      mcqTotal,
      requiredMcqScore: requiredMcqs,
      cfVerified,
      failureReason,
      submittedAt: now.toISOString(),
      cooldownUntil: cooldownUntil ? cooldownUntil.toISOString() : null,
    },
    review,
    tree,
  }
}
