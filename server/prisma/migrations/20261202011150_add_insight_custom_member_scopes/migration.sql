-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InsightScope" ADD VALUE 'MEMBER_COACHING';
ALTER TYPE "InsightScope" ADD VALUE 'CUSTOM';

-- AlterTable
ALTER TABLE "AiInsightReport" ADD COLUMN     "customScopeLabel" TEXT,
ADD COLUMN     "targetUserId" TEXT;

-- CreateIndex
CREATE INDEX "AiInsightReport_targetUserId_createdAt_idx" ON "AiInsightReport"("targetUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiInsightReport" ADD CONSTRAINT "AiInsightReport_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
