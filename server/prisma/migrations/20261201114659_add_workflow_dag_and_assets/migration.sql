-- CreateEnum
CREATE TYPE "WorkflowPhase" AS ENUM ('PRE_EVENT', 'DAY_BEFORE', 'EVENT_DAY', 'POST_EVENT');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "WorkflowTaskStatus" AS ENUM ('BACKLOG', 'READY', 'IN_PROGRESS', 'IN_REVIEW', 'VERIFIED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "EventAssetType" AS ENUM ('POSTER_DESIGN', 'BANNER_PRINT', 'PROBLEM_SET', 'EDITORIAL_SOLUTIONS', 'RULEBOOK', 'SLIDE_DECK', 'RUNBOOK', 'FORM_LINK', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetStage" AS ENUM ('DRAFT', 'STAGING', 'REVIEW', 'PRINT_READY', 'LOCKED');

-- CreateTable
CREATE TABLE "EventTask" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "phase" "WorkflowPhase" NOT NULL DEFAULT 'PRE_EVENT',
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "WorkflowTaskStatus" NOT NULL DEFAULT 'BACKLOG',
    "ownerUserId" TEXT,
    "backupUserId" TEXT,
    "departmentId" TEXT,
    "roomId" TEXT,
    "dueAt" TIMESTAMP(3),
    "estimatedMinutes" INTEGER,
    "verificationNote" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventTaskDependency" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "dependsOnTaskId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventTaskDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventAsset" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "assetType" "EventAssetType" NOT NULL DEFAULT 'OTHER',
    "stage" "AssetStage" NOT NULL DEFAULT 'DRAFT',
    "versionLabel" TEXT NOT NULL DEFAULT 'v1.0',
    "stagingUrl" TEXT,
    "finalUrl" TEXT,
    "specs" TEXT,
    "notes" TEXT,
    "linkedTaskId" TEXT,
    "inventoryItemId" TEXT,
    "ownerUserId" TEXT,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "lockedByUserId" TEXT,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventTask_eventId_status_phase_idx" ON "EventTask"("eventId", "status", "phase");

-- CreateIndex
CREATE INDEX "EventTask_ownerUserId_status_idx" ON "EventTask"("ownerUserId", "status");

-- CreateIndex
CREATE INDEX "EventTask_backupUserId_status_idx" ON "EventTask"("backupUserId", "status");

-- CreateIndex
CREATE INDEX "EventTaskDependency_eventId_taskId_idx" ON "EventTaskDependency"("eventId", "taskId");

-- CreateIndex
CREATE INDEX "EventTaskDependency_eventId_dependsOnTaskId_idx" ON "EventTaskDependency"("eventId", "dependsOnTaskId");

-- CreateIndex
CREATE UNIQUE INDEX "EventTaskDependency_taskId_dependsOnTaskId_key" ON "EventTaskDependency"("taskId", "dependsOnTaskId");

-- CreateIndex
CREATE INDEX "EventAsset_eventId_stage_assetType_idx" ON "EventAsset"("eventId", "stage", "assetType");

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_backupUserId_fkey" FOREIGN KEY ("backupUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTaskDependency" ADD CONSTRAINT "EventTaskDependency_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTaskDependency" ADD CONSTRAINT "EventTaskDependency_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "EventTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTaskDependency" ADD CONSTRAINT "EventTaskDependency_dependsOnTaskId_fkey" FOREIGN KEY ("dependsOnTaskId") REFERENCES "EventTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_linkedTaskId_fkey" FOREIGN KEY ("linkedTaskId") REFERENCES "EventTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAsset" ADD CONSTRAINT "EventAsset_lockedByUserId_fkey" FOREIGN KEY ("lockedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
