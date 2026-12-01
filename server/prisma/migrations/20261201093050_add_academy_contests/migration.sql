-- CreateEnum
CREATE TYPE "ContestPlatform" AS ENUM ('CODEFORCES', 'VJUDGE', 'LEETCODE', 'ATCODER', 'CODECHEF', 'OTHER');

-- CreateEnum
CREATE TYPE "ContestStatus" AS ENUM ('UPCOMING', 'LIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContestParticipationSource" AS ENUM ('MANUAL', 'CODEFORCES_SYNC');

-- CreateTable
CREATE TABLE "CodeforcesProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "rating" INTEGER,
    "maxRating" INTEGER,
    "rankTitle" TEXT,
    "maxRankTitle" TEXT,
    "ratingDelta30d" INTEGER NOT NULL DEFAULT 0,
    "problemsSolvedTotal" INTEGER NOT NULL DEFAULT 0,
    "problemsSolved7d" INTEGER NOT NULL DEFAULT 0,
    "problemsSolved30d" INTEGER NOT NULL DEFAULT 0,
    "recentRatedContests" INTEGER NOT NULL DEFAULT 0,
    "lastOnlineAt" TIMESTAMP(3),
    "lastSubmissionAt" TIMESTAMP(3),
    "ratingsSyncedAt" TIMESTAMP(3),
    "activitySyncedAt" TIMESTAMP(3),
    "syncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CodeforcesProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyContest" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "platform" "ContestPlatform" NOT NULL DEFAULT 'CODEFORCES',
    "externalContestId" TEXT,
    "contestUrl" TEXT,
    "editorialUrl" TEXT,
    "divisionOrTrack" TEXT,
    "description" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "status" "ContestStatus" NOT NULL DEFAULT 'UPCOMING',
    "targetYears" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "problemCount" INTEGER,
    "createdByUserId" TEXT,
    "lastCfSyncAt" TIMESTAMP(3),
    "lastCfSyncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademyContest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContestParticipation" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "participated" BOOLEAN NOT NULL DEFAULT true,
    "problemsSolved" INTEGER NOT NULL DEFAULT 0,
    "upsolvedCount" INTEGER NOT NULL DEFAULT 0,
    "rank" INTEGER,
    "ratingDelta" INTEGER,
    "source" "ContestParticipationSource" NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContestParticipation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CodeforcesProfile_userId_key" ON "CodeforcesProfile"("userId");

-- CreateIndex
CREATE INDEX "CodeforcesProfile_rating_idx" ON "CodeforcesProfile"("rating");

-- CreateIndex
CREATE INDEX "CodeforcesProfile_activitySyncedAt_idx" ON "CodeforcesProfile"("activitySyncedAt");

-- CreateIndex
CREATE INDEX "AcademyContest_startsAt_status_idx" ON "AcademyContest"("startsAt", "status");

-- CreateIndex
CREATE INDEX "ContestParticipation_userId_idx" ON "ContestParticipation"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ContestParticipation_contestId_userId_key" ON "ContestParticipation"("contestId", "userId");

-- AddForeignKey
ALTER TABLE "CodeforcesProfile" ADD CONSTRAINT "CodeforcesProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyContest" ADD CONSTRAINT "AcademyContest_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestParticipation" ADD CONSTRAINT "ContestParticipation_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "AcademyContest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestParticipation" ADD CONSTRAINT "ContestParticipation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
