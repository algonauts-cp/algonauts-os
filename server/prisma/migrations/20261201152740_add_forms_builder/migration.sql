-- CreateEnum
CREATE TYPE "FormStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FormFieldType" AS ENUM ('SHORT_TEXT', 'LONG_TEXT', 'EMAIL', 'PHONE', 'NUMBER', 'SELECT', 'MULTI_SELECT', 'CHECKBOX', 'URL');

-- CreateEnum
CREATE TYPE "FormVisibility" AS ENUM ('PUBLIC', 'CLUB_ONLY');

-- CreateTable
CREATE TABLE "ClubForm" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "FormStatus" NOT NULL DEFAULT 'DRAFT',
    "visibility" "FormVisibility" NOT NULL DEFAULT 'PUBLIC',
    "eventId" TEXT,
    "autoSyncCheckin" BOOLEAN NOT NULL DEFAULT false,
    "allowMultiple" BOOLEAN NOT NULL DEFAULT false,
    "closesAt" TIMESTAMP(3),
    "confirmationMessage" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubFormField" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "helpText" TEXT,
    "fieldType" "FormFieldType" NOT NULL DEFAULT 'SHORT_TEXT',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "placeholder" TEXT,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "checkinMapping" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubFormField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubFormSubmission" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "submittedByUserId" TEXT,
    "submitterName" TEXT,
    "submitterEmail" TEXT,
    "answers" JSONB NOT NULL,
    "syncedCheckinId" TEXT,
    "passCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubFormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClubForm_slug_key" ON "ClubForm"("slug");

-- CreateIndex
CREATE INDEX "ClubForm_status_updatedAt_idx" ON "ClubForm"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "ClubForm_eventId_idx" ON "ClubForm"("eventId");

-- CreateIndex
CREATE INDEX "ClubFormField_formId_sortOrder_idx" ON "ClubFormField"("formId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ClubFormField_formId_key_key" ON "ClubFormField"("formId", "key");

-- CreateIndex
CREATE INDEX "ClubFormSubmission_formId_createdAt_idx" ON "ClubFormSubmission"("formId", "createdAt");

-- CreateIndex
CREATE INDEX "ClubFormSubmission_formId_submitterEmail_idx" ON "ClubFormSubmission"("formId", "submitterEmail");

-- AddForeignKey
ALTER TABLE "ClubForm" ADD CONSTRAINT "ClubForm_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubForm" ADD CONSTRAINT "ClubForm_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubFormField" ADD CONSTRAINT "ClubFormField_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubFormSubmission" ADD CONSTRAINT "ClubFormSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "ClubForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubFormSubmission" ADD CONSTRAINT "ClubFormSubmission_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClubFormSubmission" ADD CONSTRAINT "ClubFormSubmission_syncedCheckinId_fkey" FOREIGN KEY ("syncedCheckinId") REFERENCES "EventCheckin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
