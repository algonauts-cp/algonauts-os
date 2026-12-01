-- CreateEnum
CREATE TYPE "InsightScope" AS ENUM ('CLUB_PULSE', 'EVENT_RETROSPECTIVE', 'ACADEMY_COACHING', 'STORE_FORECAST');

-- CreateEnum
CREATE TYPE "InsightEngineMode" AS ENUM ('LOCAL_SYNTHESIS', 'GEMINI_ENHANCED');

-- CreateTable
CREATE TABLE "AiProviderSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "modelName" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "apiKeyEnc" TEXT,
    "updatedByUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiProviderSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiInsightReport" (
    "id" TEXT NOT NULL,
    "scope" "InsightScope" NOT NULL DEFAULT 'CLUB_PULSE',
    "engineMode" "InsightEngineMode" NOT NULL DEFAULT 'LOCAL_SYNTHESIS',
    "modelUsed" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "highlights" JSONB NOT NULL,
    "risks" JSONB NOT NULL,
    "recommendations" JSONB NOT NULL,
    "metricsSnapshot" JSONB NOT NULL,
    "fallbackReason" TEXT,
    "eventId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiInsightReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiInsightReport_scope_createdAt_idx" ON "AiInsightReport"("scope", "createdAt");

-- CreateIndex
CREATE INDEX "AiInsightReport_eventId_createdAt_idx" ON "AiInsightReport"("eventId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiProviderSetting" ADD CONSTRAINT "AiProviderSetting_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiInsightReport" ADD CONSTRAINT "AiInsightReport_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiInsightReport" ADD CONSTRAINT "AiInsightReport_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
