-- AlterEnum
ALTER TYPE "SkillProblemPlatform" ADD VALUE 'ATCODER';

-- AlterTable
ALTER TABLE "User" ADD COLUMN "atcoderHandle" TEXT;

-- AlterTable
ALTER TABLE "SkillNodeProblem" ADD COLUMN "difficultyTag" TEXT,
ADD COLUMN "hintMarkdown" TEXT;
