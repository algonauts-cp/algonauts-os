-- CreateEnum
CREATE TYPE "EventCategory" AS ENUM ('CONTEST', 'WORKSHOP', 'HACKATHON', 'ORIENTATION', 'GENERAL');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'PLANNING', 'READY', 'LIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventTempRole" AS ENUM ('EVENT_LEAD', 'STAGE_COORDINATOR', 'ROOM_IN_CHARGE', 'REGISTRATION_DESK', 'TECH_SUPPORT', 'PROBLEM_SETTER', 'JUDGE', 'LOGISTICS_RUNNER', 'PHOTOGRAPHY_MEDIA', 'VOLUNTEER');

-- CreateEnum
CREATE TYPE "RoomZoneKind" AS ENUM ('REGISTRATION', 'MAIN_STAGE', 'CONTEST_LAB', 'WORKSHOP_ROOM', 'HELP_DESK', 'HOLDING_STORAGE', 'REFRESHMENTS', 'OTHER');

-- CreateEnum
CREATE TYPE "RoomAllocationStatus" AS ENUM ('PLANNED', 'READY', 'ACTIVE', 'FULL', 'CLOSED');

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "EventCategory" NOT NULL DEFAULT 'CONTEST',
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "description" TEXT,
    "venueSummary" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "expectedParticipants" INTEGER,
    "leadUserId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRoom" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "roomCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "building" TEXT,
    "floorLabel" TEXT NOT NULL DEFAULT 'Floor 1',
    "zoneKind" "RoomZoneKind" NOT NULL DEFAULT 'CONTEST_LAB',
    "capacity" INTEGER NOT NULL,
    "allocatedCount" INTEGER NOT NULL DEFAULT 0,
    "gridRow" INTEGER NOT NULL DEFAULT 1,
    "gridCol" INTEGER NOT NULL DEFAULT 1,
    "facilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "status" "RoomAllocationStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRosterMember" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isEventLead" BOOLEAN NOT NULL DEFAULT false,
    "temporaryRole" "EventTempRole" NOT NULL DEFAULT 'VOLUNTEER',
    "roleLabel" TEXT,
    "assignedRoomId" TEXT,
    "addedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventRosterMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_slug_key" ON "Event"("slug");

-- CreateIndex
CREATE INDEX "Event_status_startsAt_idx" ON "Event"("status", "startsAt");

-- CreateIndex
CREATE INDEX "Event_leadUserId_idx" ON "Event"("leadUserId");

-- CreateIndex
CREATE INDEX "EventRoom_eventId_floorLabel_gridRow_gridCol_idx" ON "EventRoom"("eventId", "floorLabel", "gridRow", "gridCol");

-- CreateIndex
CREATE UNIQUE INDEX "EventRoom_eventId_roomCode_key" ON "EventRoom"("eventId", "roomCode");

-- CreateIndex
CREATE INDEX "EventRosterMember_userId_idx" ON "EventRosterMember"("userId");

-- CreateIndex
CREATE INDEX "EventRosterMember_assignedRoomId_idx" ON "EventRosterMember"("assignedRoomId");

-- CreateIndex
CREATE UNIQUE INDEX "EventRosterMember_eventId_userId_key" ON "EventRosterMember"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_leadUserId_fkey" FOREIGN KEY ("leadUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRoom" ADD CONSTRAINT "EventRoom_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRosterMember" ADD CONSTRAINT "EventRosterMember_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRosterMember" ADD CONSTRAINT "EventRosterMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRosterMember" ADD CONSTRAINT "EventRosterMember_assignedRoomId_fkey" FOREIGN KEY ("assignedRoomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRosterMember" ADD CONSTRAINT "EventRosterMember_addedByUserId_fkey" FOREIGN KEY ("addedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
