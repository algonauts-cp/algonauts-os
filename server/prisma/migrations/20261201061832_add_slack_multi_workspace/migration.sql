-- CreateEnum
CREATE TYPE "SlackWorkspaceKind" AS ENUM ('CLUB', 'YEAR_BATCH');

-- CreateEnum
CREATE TYPE "SlackDispatchKind" AS ENUM ('BROADCAST', 'DIRECT_PING', 'AUDIT_ALERT');

-- CreateEnum
CREATE TYPE "SlackDispatchStatus" AS ENUM ('SENT', 'FAILED');

-- CreateTable
CREATE TABLE "SlackWorkspace" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SlackWorkspaceKind" NOT NULL DEFAULT 'YEAR_BATCH',
    "slackTeamId" TEXT,
    "botTokenEnc" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackChannel" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slackChannelId" TEXT,
    "webhookUrlEnc" TEXT,
    "purpose" TEXT,
    "isAuditChannel" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberSlackIdentity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "slackUserId" TEXT NOT NULL,
    "slackHandle" TEXT,
    "verifiedByEmail" TEXT,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberSlackIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackDispatchLog" (
    "id" TEXT NOT NULL,
    "kind" "SlackDispatchKind" NOT NULL,
    "status" "SlackDispatchStatus" NOT NULL,
    "actorUserId" TEXT,
    "targetUserId" TEXT,
    "workspaceId" TEXT,
    "channelId" TEXT,
    "title" TEXT NOT NULL,
    "messagePreview" TEXT NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlackDispatchLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SlackWorkspace_slug_key" ON "SlackWorkspace"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "SlackWorkspace_name_key" ON "SlackWorkspace"("name");

-- CreateIndex
CREATE UNIQUE INDEX "SlackWorkspace_slackTeamId_key" ON "SlackWorkspace"("slackTeamId");

-- CreateIndex
CREATE INDEX "SlackWorkspace_isActive_kind_name_idx" ON "SlackWorkspace"("isActive", "kind", "name");

-- CreateIndex
CREATE INDEX "SlackChannel_workspaceId_isActive_idx" ON "SlackChannel"("workspaceId", "isActive");

-- CreateIndex
CREATE INDEX "SlackChannel_isAuditChannel_isActive_idx" ON "SlackChannel"("isAuditChannel", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SlackChannel_workspaceId_name_key" ON "SlackChannel"("workspaceId", "name");

-- CreateIndex
CREATE INDEX "MemberSlackIdentity_userId_idx" ON "MemberSlackIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberSlackIdentity_userId_workspaceId_key" ON "MemberSlackIdentity"("userId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberSlackIdentity_workspaceId_slackUserId_key" ON "MemberSlackIdentity"("workspaceId", "slackUserId");

-- CreateIndex
CREATE INDEX "SlackDispatchLog_createdAt_idx" ON "SlackDispatchLog"("createdAt");

-- CreateIndex
CREATE INDEX "SlackDispatchLog_kind_createdAt_idx" ON "SlackDispatchLog"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "SlackWorkspace" ADD CONSTRAINT "SlackWorkspace_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackChannel" ADD CONSTRAINT "SlackChannel_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SlackWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSlackIdentity" ADD CONSTRAINT "MemberSlackIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberSlackIdentity" ADD CONSTRAINT "MemberSlackIdentity_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SlackWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackDispatchLog" ADD CONSTRAINT "SlackDispatchLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackDispatchLog" ADD CONSTRAINT "SlackDispatchLog_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackDispatchLog" ADD CONSTRAINT "SlackDispatchLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SlackWorkspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackDispatchLog" ADD CONSTRAINT "SlackDispatchLog_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SlackChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
