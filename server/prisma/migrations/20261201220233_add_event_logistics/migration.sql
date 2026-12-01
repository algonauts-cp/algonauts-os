-- CreateEnum
CREATE TYPE "EventLogisticsStatus" AS ENUM ('NEEDED', 'ORDERED', 'READY', 'PACKED', 'DEPLOYED');

-- CreateTable
CREATE TABLE "EventLogisticsItem" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'General',
    "requiredQty" INTEGER NOT NULL,
    "securedQty" INTEGER NOT NULL DEFAULT 0,
    "unitLabel" TEXT NOT NULL DEFAULT 'pcs',
    "status" "EventLogisticsStatus" NOT NULL DEFAULT 'NEEDED',
    "estimatedUnitCostInr" INTEGER,
    "assignedRoomId" TEXT,
    "assigneeUserId" TEXT,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventLogisticsItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventLogisticsItem_eventId_status_idx" ON "EventLogisticsItem"("eventId", "status");

-- CreateIndex
CREATE INDEX "EventLogisticsItem_assignedRoomId_idx" ON "EventLogisticsItem"("assignedRoomId");

-- AddForeignKey
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_assignedRoomId_fkey" FOREIGN KEY ("assignedRoomId") REFERENCES "EventRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_assigneeUserId_fkey" FOREIGN KEY ("assigneeUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
