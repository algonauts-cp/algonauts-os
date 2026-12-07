-- CreateEnum
CREATE TYPE "ContestProblemSolveState" AS ENUM ('UNSOLVED', 'SOLVED_LIVE', 'UPSOLVED');

-- AlterTable
ALTER TABLE "Certificate"
ADD COLUMN     "skillTrackKey" TEXT,
ADD COLUMN     "skillTrackLabel" TEXT;

-- CreateTable
CREATE TABLE "AcademyContestProblem" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "indexLabel" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rating" INTEGER,
    "cfContestId" INTEGER,
    "cfProblemIndex" TEXT,
    "problemUrl" TEXT,
    "tags" JSONB,
    "skillNodeId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademyContestProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContestProblemProgress" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" "ContestProblemSolveState" NOT NULL DEFAULT 'UNSOLVED',
    "solvedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'CODEFORCES_SYNC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContestProblemProgress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Certificate_userId_skillTrackKey_idx" ON "Certificate"("userId", "skillTrackKey");

-- CreateIndex
CREATE INDEX "AcademyContestProblem_skillNodeId_idx" ON "AcademyContestProblem"("skillNodeId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyContestProblem_contestId_indexLabel_key" ON "AcademyContestProblem"("contestId", "indexLabel");

-- CreateIndex
CREATE INDEX "ContestProblemProgress_userId_state_idx" ON "ContestProblemProgress"("userId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "ContestProblemProgress_problemId_userId_key" ON "ContestProblemProgress"("problemId", "userId");

-- AddForeignKey
ALTER TABLE "AcademyContestProblem" ADD CONSTRAINT "AcademyContestProblem_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "AcademyContest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyContestProblem" ADD CONSTRAINT "AcademyContestProblem_skillNodeId_fkey" FOREIGN KEY ("skillNodeId") REFERENCES "SkillNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestProblemProgress" ADD CONSTRAINT "ContestProblemProgress_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "AcademyContestProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestProblemProgress" ADD CONSTRAINT "ContestProblemProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
