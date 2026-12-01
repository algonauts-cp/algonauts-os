-- CreateEnum
CREATE TYPE "CheckinStatus" AS ENUM ('REGISTERED', 'CHECKED_IN', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "RunsheetStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'COMPLETED', 'DELAYED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "IncidentSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "IncidentCategory" AS ENUM ('TECH_AV', 'NETWORK_JUDGE', 'FACILITY_SEATING', 'LOGISTICS_SUPPLIES', 'PARTICIPANT_DISCIPLINE', 'OTHER');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED');

-- CreateTable
CREATE TABLE "EventCheckin" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "passCode" TEXT NOT NULL,
    "participantName" TEXT NOT NULL,
    "participantEmail" TEXT NOT NULL,
    "rollNumber" TEXT,
    "batch" TEXT,
    "teamOrHandle" TEXT,
    "status" "CheckinStatus" NOT NULL DEFAULT 'REGISTERED',
    "assignedRoomId" TEXT,
    "checkedInAt" TIMESTAMP(3),
    "checkedInByUserId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventCheckin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRunsheetItem" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "roomId" TEXT,
    "ownerUserId" TEXT,
    "status" "RunsheetStatus" NOT NULL DEFAULT 'UPCOMING',
    "actualStartedAt" TIMESTAMP(3),
    "actualCompletedAt" TIMESTAMP(3),
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventRunsheetItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventIncident" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "severity" "IncidentSeverity" NOT NULL DEFAULT 'MEDIUM',
    "category" "IncidentCategory" NOT NULL DEFAULT 'OTHER',
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "roomId" TEXT,
    "reportedByUserId" TEXT,
    "assignedToUserId" TEXT,
    "resolutionNote" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventCheckin_eventId_status_idx" ON "EventCheckin"("eventId", "status");

-- CreateIndex
CREATE INDEX "EventCheckin_assignedRoomId_status_idx" ON "EventCheckin"("assignedRoomId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EventCheckin_eventId_participantEmail_key" ON "EventCheckin"("eventId", "participantEmail");

-- CreateIndex
CREATE UNIQUE INDEX "EventCheckin_eventId_passCode_key" ON "EventCheckin"("eventId", "passCode");

-- CreateIndex
CREATE INDEX "EventRunsheetItem_eventId_scheduledAt_idx" ON "EventRunsheetItem"("eventId", "scheduledAt");

-- CreateIndex
CREATE INDEX "EventIncident_eventId_status_severity_idx" ON "EventIncident"("eventId", "status", "severity");

-- AddForeignKey
ALTER TABLE "EventCheckin" ADD CONSTRAINT "EventCheckin_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCheckin" ADD CONSTRAINT "EventCheckin_assignedRoomId_fkey" FOREIGN KEY ("assignedRoomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCheckin" ADD CONSTRAINT "EventCheckin_checkedInByUserId_fkey" FOREIGN KEY ("checkedInByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRunsheetItem" ADD CONSTRAINT "EventRunsheetItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRunsheetItem" ADD CONSTRAINT "EventRunsheetItem_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRunsheetItem" ADD CONSTRAINT "EventRunsheetItem_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventIncident" ADD CONSTRAINT "EventIncident_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventIncident" ADD CONSTRAINT "EventIncident_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventIncident" ADD CONSTRAINT "EventIncident_reportedByUserId_fkey" FOREIGN KEY ("reportedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventIncident" ADD CONSTRAINT "EventIncident_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventIncident" ADD CONSTRAINT "EventIncident_resolvedByUserId_fkey" FOREIGN KEY ("resolvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
