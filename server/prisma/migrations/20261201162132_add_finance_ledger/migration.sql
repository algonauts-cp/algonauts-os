-- CreateEnum
CREATE TYPE "FinanceEntryKind" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "FinanceCategory" AS ENUM ('SPONSORSHIP', 'COLLEGE_ALLOCATION', 'REGISTRATION_FEE', 'EVENT_SUPPLIES', 'PRINTING', 'MERCHANDISE', 'PRIZES', 'SOFTWARE_INFRA', 'TRAVEL', 'REFRESHMENTS', 'OTHER');

-- CreateEnum
CREATE TYPE "ReimbursementStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REIMBURSED', 'REJECTED');

-- CreateTable
CREATE TABLE "FinanceTransaction" (
    "id" TEXT NOT NULL,
    "kind" "FinanceEntryKind" NOT NULL,
    "category" "FinanceCategory" NOT NULL DEFAULT 'OTHER',
    "title" TEXT NOT NULL,
    "amountInr" INTEGER NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sponsorOrCounterparty" TEXT,
    "referenceCode" TEXT,
    "receiptUrl" TEXT,
    "notes" TEXT,
    "eventId" TEXT,
    "recordedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReimbursementClaim" (
    "id" TEXT NOT NULL,
    "claimCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "FinanceCategory" NOT NULL DEFAULT 'EVENT_SUPPLIES',
    "amountInr" INTEGER NOT NULL,
    "incurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "upiOrPaymentHint" TEXT,
    "receiptUrl" TEXT,
    "notes" TEXT,
    "status" "ReimbursementStatus" NOT NULL DEFAULT 'SUBMITTED',
    "claimantUserId" TEXT NOT NULL,
    "eventId" TEXT,
    "procurementId" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "reimbursedAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "linkedLedgerTxId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReimbursementClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinanceTransaction_kind_occurredAt_idx" ON "FinanceTransaction"("kind", "occurredAt");

-- CreateIndex
CREATE INDEX "FinanceTransaction_eventId_idx" ON "FinanceTransaction"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "ReimbursementClaim_claimCode_key" ON "ReimbursementClaim"("claimCode");

-- CreateIndex
CREATE INDEX "ReimbursementClaim_status_createdAt_idx" ON "ReimbursementClaim"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ReimbursementClaim_claimantUserId_status_idx" ON "ReimbursementClaim"("claimantUserId", "status");

-- CreateIndex
CREATE INDEX "ReimbursementClaim_eventId_idx" ON "ReimbursementClaim"("eventId");

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementClaim" ADD CONSTRAINT "ReimbursementClaim_claimantUserId_fkey" FOREIGN KEY ("claimantUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementClaim" ADD CONSTRAINT "ReimbursementClaim_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementClaim" ADD CONSTRAINT "ReimbursementClaim_procurementId_fkey" FOREIGN KEY ("procurementId") REFERENCES "ProcurementRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementClaim" ADD CONSTRAINT "ReimbursementClaim_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementClaim" ADD CONSTRAINT "ReimbursementClaim_linkedLedgerTxId_fkey" FOREIGN KEY ("linkedLedgerTxId") REFERENCES "FinanceTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
