-- CreateEnum
CREATE TYPE "SkillProblemPlatform" AS ENUM ('CODEFORCES', 'LEETCODE', 'CSES', 'OTHER');

-- CreateEnum
CREATE TYPE "SkillNodeProgressStatus" AS ENUM ('LOCKED', 'UNLOCKED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED_BY_TEST');

-- CreateTable
CREATE TABLE "SkillNode" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Core DSA',
    "summary" TEXT,
    "guideMarkdown" TEXT,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "posX" INTEGER NOT NULL DEFAULT 100,
    "posY" INTEGER NOT NULL DEFAULT 100,
    "minRequiredCount" INTEGER,
    "resources" JSONB NOT NULL DEFAULT '[]',
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillNode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillEdge" (
    "id" TEXT NOT NULL,
    "fromNodeId" TEXT NOT NULL,
    "toNodeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillEdge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillNodeProblem" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "platform" "SkillProblemPlatform" NOT NULL DEFAULT 'CODEFORCES',
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "difficulty" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillNodeProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberSkillNodeProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "status" "SkillNodeProgressStatus" NOT NULL DEFAULT 'UNLOCKED',
    "completedAt" TIMESTAMP(3),
    "skippedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberSkillNodeProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberSkillProblemCompletion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "submissionUrl" TEXT,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberSkillProblemCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SkillNode_slug_key" ON "SkillNode"("slug");

-- CreateIndex
CREATE INDEX "SkillNode_tier_posY_idx" ON "SkillNode"("tier", "posY");

-- CreateIndex
CREATE INDEX "SkillEdge_toNodeId_idx" ON "SkillEdge"("toNodeId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillEdge_fromNodeId_toNodeId_key" ON "SkillEdge"("fromNodeId", "toNodeId");

-- CreateIndex
CREATE INDEX "SkillNodeProblem_nodeId_sortOrder_idx" ON "SkillNodeProblem"("nodeId", "sortOrder");

-- CreateIndex
CREATE INDEX "MemberSkillNodeProgress_nodeId_idx" ON "MemberSkillNodeProgress"("nodeId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberSkillNodeProgress_userId_nodeId_key" ON "MemberSkillNodeProgress"("userId", "nodeId");

-- CreateIndex
CREATE INDEX "MemberSkillProblemCompletion_userId_idx" ON "MemberSkillProblemCompletion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberSkillProblemCompletion_userId_problemId_key" ON "MemberSkillProblemCompletion"("userId", "problemId");

-- AddForeignKey
ALTER TABLE "SkillNode" ADD CONSTRAINT "SkillNode_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillEdge" ADD CONSTRAINT "SkillEdge_fromNodeId_fkey" FOREIGN KEY ("fromNodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillEdge" ADD CONSTRAINT "SkillEdge_toNodeId_fkey" FOREIGN KEY ("toNodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillNodeProblem" ADD CONSTRAINT "SkillNodeProblem_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSkillNodeProgress" ADD CONSTRAINT "MemberSkillNodeProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSkillNodeProgress" ADD CONSTRAINT "MemberSkillNodeProgress_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SkillNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSkillProblemCompletion" ADD CONSTRAINT "MemberSkillProblemCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSkillProblemCompletion" ADD CONSTRAINT "MemberSkillProblemCompletion_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "SkillNodeProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
