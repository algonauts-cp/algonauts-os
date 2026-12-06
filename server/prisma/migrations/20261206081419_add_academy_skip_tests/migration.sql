-- CreateEnum
CREATE TYPE "SkillSkipAttemptStatus" AS ENUM ('ACTIVE', 'PASSED', 'FAILED');

-- CreateTable
CREATE TABLE "SkillSkipQuestion" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "explanation" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillSkipQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillSkipChallengeProblem" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "difficulty" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillSkipChallengeProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillSkipAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "status" "SkillSkipAttemptStatus" NOT NULL DEFAULT 'ACTIVE',
    "challengeProblemId" TEXT,
    "challengeExternalId" TEXT,
    "challengeTitle" TEXT,
    "challengeUrl" TEXT,
    "questionOrderIds" JSONB NOT NULL DEFAULT '[]',
    "mcqAnswers" JSONB,
    "mcqScore" INTEGER,
    "mcqTotal" INTEGER,
    "cfVerified" BOOLEAN NOT NULL DEFAULT false,
    "durationMinutes" INTEGER NOT NULL DEFAULT 35,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "cooldownUntil" TIMESTAMP(3),
    "failureReason" TEXT,

    CONSTRAINT "SkillSkipAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SkillSkipQuestion_nodeId_sortOrder_idx" ON "SkillSkipQuestion"("nodeId", "sortOrder");

-- CreateIndex
CREATE INDEX "SkillSkipChallengeProblem_nodeId_idx" ON "SkillSkipChallengeProblem"("nodeId");

-- CreateIndex
CREATE INDEX "SkillSkipAttempt_userId_nodeId_startedAt_idx" ON "SkillSkipAttempt"("userId", "nodeId", "startedAt");

-- CreateIndex
CREATE INDEX "SkillSkipAttempt_nodeId_status_idx" ON "SkillSkipAttempt"("nodeId", "status");

-- AddForeignKey
ALTER TABLE "SkillSkipQuestion" ADD CONSTRAINT "SkillSkipQuestion_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillSkipChallengeProblem" ADD CONSTRAINT "SkillSkipChallengeProblem_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillSkipAttempt" ADD CONSTRAINT "SkillSkipAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillSkipAttempt" ADD CONSTRAINT "SkillSkipAttempt_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillSkipAttempt" ADD CONSTRAINT "SkillSkipAttempt_challengeProblemId_fkey" FOREIGN KEY ("challengeProblemId") REFERENCES "SkillSkipChallengeProblem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
