-- CreateEnum
CREATE TYPE "MailProviderType" AS ENUM ('DRY_RUN', 'GMAIL_OAUTH', 'BREVO', 'RESEND');

-- CreateEnum
CREATE TYPE "MailDispatchKind" AS ENUM ('BLAST', 'TRANSACTIONAL', 'TEST');

-- CreateEnum
CREATE TYPE "MailDispatchStatus" AS ENUM ('SENT', 'DRY_RUN', 'FAILED');

-- CreateTable
CREATE TABLE "MailProviderSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "provider" "MailProviderType" NOT NULL DEFAULT 'DRY_RUN',
    "senderName" TEXT NOT NULL DEFAULT 'Algonauts Programming Club',
    "senderEmail" TEXT NOT NULL DEFAULT 'algonautscp@gmail.com',
    "replyToEmail" TEXT,
    "apiKeyEnc" TEXT,
    "gmailAccountEmail" TEXT,
    "gmailRefreshTokenEnc" TEXT,
    "gmailAccessTokenEnc" TEXT,
    "gmailAccessTokenExpiresAt" TIMESTAMP(3),
    "autoSendFormPasses" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailProviderSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailTemplate" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyMarkdown" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailDispatchLog" (
    "id" TEXT NOT NULL,
    "kind" "MailDispatchKind" NOT NULL DEFAULT 'BLAST',
    "status" "MailDispatchStatus" NOT NULL,
    "provider" "MailProviderType" NOT NULL,
    "actorUserId" TEXT,
    "eventId" TEXT,
    "formId" TEXT,
    "subject" TEXT NOT NULL,
    "audienceSummary" TEXT NOT NULL,
    "recipientCount" INTEGER NOT NULL,
    "sentCount" INTEGER NOT NULL,
    "failedCount" INTEGER NOT NULL,
    "recipientSample" JSONB NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MailDispatchLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MailTemplate_slug_key" ON "MailTemplate"("slug");

-- CreateIndex
CREATE INDEX "MailDispatchLog_createdAt_idx" ON "MailDispatchLog"("createdAt");

-- CreateIndex
CREATE INDEX "MailDispatchLog_kind_createdAt_idx" ON "MailDispatchLog"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "MailProviderSetting" ADD CONSTRAINT "MailProviderSetting_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailTemplate" ADD CONSTRAINT "MailTemplate_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailDispatchLog" ADD CONSTRAINT "MailDispatchLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailDispatchLog" ADD CONSTRAINT "MailDispatchLog_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailDispatchLog" ADD CONSTRAINT "MailDispatchLog_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE SET NULL ON UPDATE CASCADE;
