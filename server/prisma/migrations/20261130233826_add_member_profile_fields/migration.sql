-- AlterTable
ALTER TABLE "User" ADD COLUMN     "batch" TEXT,
ADD COLUMN     "cfHandle" TEXT,
ADD COLUMN     "codechefHandle" TEXT,
ADD COLUMN     "githubHandle" TEXT,
ADD COLUMN     "graduationYear" INTEGER,
ADD COLUMN     "leetcodeHandle" TEXT,
ADD COLUMN     "linkedinUrl" TEXT;

-- CreateIndex
CREATE INDEX "User_isActive_name_idx" ON "User"("isActive", "name");

-- CreateIndex
CREATE INDEX "User_graduationYear_idx" ON "User"("graduationYear");
