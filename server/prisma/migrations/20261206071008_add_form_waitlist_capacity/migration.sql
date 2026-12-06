-- CreateEnum
CREATE TYPE "FormSubmissionStatus" AS ENUM ('CONFIRMED', 'WAITLISTED');

-- AlterTable
ALTER TABLE "ClubForm" ADD COLUMN     "maxSubmissions" INTEGER,
ADD COLUMN     "waitlistEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ClubFormSubmission" ADD COLUMN     "status" "FormSubmissionStatus" NOT NULL DEFAULT 'CONFIRMED';

-- CreateIndex
CREATE INDEX "ClubFormSubmission_formId_status_createdAt_idx" ON "ClubFormSubmission"("formId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ClubFormSubmission_submitterEmail_idx" ON "ClubFormSubmission"("submitterEmail");

-- CreateIndex
CREATE INDEX "EventCheckin_participantEmail_idx" ON "EventCheckin"("participantEmail");
