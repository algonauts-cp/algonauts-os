-- CreateTable
CREATE TABLE "OAuthConsumedNonce" (
    "nonce" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthConsumedNonce_pkey" PRIMARY KEY ("nonce")
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "resetTime" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "OAuthConsumedNonce_expiresAt_idx" ON "OAuthConsumedNonce"("expiresAt");

-- CreateIndex
CREATE INDEX "RateLimitBucket_resetTime_idx" ON "RateLimitBucket"("resetTime");

-- CreateIndex (Partial unique index enforcing at most one ACTIVE skip attempt per user and topic)
CREATE UNIQUE INDEX "SkillSkipAttempt_active_user_node_key" ON "SkillSkipAttempt"("userId", "nodeId") WHERE "status" = 'ACTIVE';
