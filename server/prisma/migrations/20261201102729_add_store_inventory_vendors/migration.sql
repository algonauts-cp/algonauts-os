-- CreateEnum
CREATE TYPE "InventoryCategory" AS ENUM ('AUDIO_VIDEO', 'CABLES_ADAPTERS', 'PRINT_SIGNAGE', 'STATIONERY', 'SWAG_PRIZES', 'HARDWARE_MISC');

-- CreateEnum
CREATE TYPE "InventoryItemKind" AS ENUM ('REUSABLE_ASSET', 'CONSUMABLE');

-- CreateEnum
CREATE TYPE "AssetCondition" AS ENUM ('NEW', 'GOOD', 'FAIR', 'DAMAGED', 'RETIRED');

-- CreateEnum
CREATE TYPE "CheckoutStatus" AS ENUM ('CHECKED_OUT', 'RETURNED', 'CONSUMED', 'DAMAGED_OR_LOST');

-- CreateEnum
CREATE TYPE "VendorCategory" AS ENUM ('PRINTING', 'MERCHANDISE', 'HARDWARE', 'STATIONERY', 'REFRESHMENTS', 'AV_RENTAL', 'OTHER');

-- CreateEnum
CREATE TYPE "ProcurementStatus" AS ENUM ('PLANNED', 'APPROVED', 'PURCHASED', 'SUBSTITUTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL,
    "sku" TEXT,
    "name" TEXT NOT NULL,
    "category" "InventoryCategory" NOT NULL DEFAULT 'HARDWARE_MISC',
    "kind" "InventoryItemKind" NOT NULL DEFAULT 'REUSABLE_ASSET',
    "totalQty" INTEGER NOT NULL,
    "availableQty" INTEGER NOT NULL,
    "minThreshold" INTEGER NOT NULL DEFAULT 0,
    "condition" "AssetCondition" NOT NULL DEFAULT 'GOOD',
    "storageLocation" TEXT,
    "unitLabel" TEXT NOT NULL DEFAULT 'pcs',
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryCheckout" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "custodianUserId" TEXT NOT NULL,
    "issuedByUserId" TEXT,
    "returnedByUserId" TEXT,
    "quantity" INTEGER NOT NULL,
    "status" "CheckoutStatus" NOT NULL DEFAULT 'CHECKED_OUT',
    "purpose" TEXT,
    "dueAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMP(3),
    "returnCondition" "AssetCondition",
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "VendorCategory" NOT NULL DEFAULT 'OTHER',
    "contactPerson" TEXT,
    "contactChannel" TEXT,
    "email" TEXT,
    "address" TEXT,
    "paymentTerms" TEXT,
    "leadTimeDays" INTEGER,
    "isPreferred" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcurementRequest" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "eventLabel" TEXT,
    "status" "ProcurementStatus" NOT NULL DEFAULT 'PLANNED',
    "plannedItemName" TEXT NOT NULL,
    "plannedQty" INTEGER NOT NULL,
    "unitLabel" TEXT NOT NULL DEFAULT 'pcs',
    "estimatedCostInr" INTEGER,
    "plannedVendorId" TEXT,
    "isSubstituted" BOOLEAN NOT NULL DEFAULT false,
    "actualItemName" TEXT,
    "actualQty" INTEGER,
    "actualCostInr" INTEGER,
    "actualVendorId" TEXT,
    "substitutionReason" TEXT,
    "inventoryItemId" TEXT,
    "restockedToInventory" BOOLEAN NOT NULL DEFAULT false,
    "receiptUrl" TEXT,
    "neededBy" TIMESTAMP(3),
    "purchasedAt" TIMESTAMP(3),
    "notes" TEXT,
    "requestedByUserId" TEXT,
    "approvedByUserId" TEXT,
    "purchasedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcurementRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_sku_key" ON "InventoryItem"("sku");

-- CreateIndex
CREATE INDEX "InventoryItem_isActive_category_name_idx" ON "InventoryItem"("isActive", "category", "name");

-- CreateIndex
CREATE INDEX "InventoryCheckout_itemId_status_idx" ON "InventoryCheckout"("itemId", "status");

-- CreateIndex
CREATE INDEX "InventoryCheckout_custodianUserId_status_idx" ON "InventoryCheckout"("custodianUserId", "status");

-- CreateIndex
CREATE INDEX "InventoryCheckout_status_dueAt_idx" ON "InventoryCheckout"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_name_key" ON "Vendor"("name");

-- CreateIndex
CREATE INDEX "Vendor_isActive_category_name_idx" ON "Vendor"("isActive", "category", "name");

-- CreateIndex
CREATE INDEX "ProcurementRequest_status_createdAt_idx" ON "ProcurementRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryCheckout" ADD CONSTRAINT "InventoryCheckout_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryCheckout" ADD CONSTRAINT "InventoryCheckout_custodianUserId_fkey" FOREIGN KEY ("custodianUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryCheckout" ADD CONSTRAINT "InventoryCheckout_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryCheckout" ADD CONSTRAINT "InventoryCheckout_returnedByUserId_fkey" FOREIGN KEY ("returnedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vendor" ADD CONSTRAINT "Vendor_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_plannedVendorId_fkey" FOREIGN KEY ("plannedVendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_actualVendorId_fkey" FOREIGN KEY ("actualVendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementRequest" ADD CONSTRAINT "ProcurementRequest_purchasedByUserId_fkey" FOREIGN KEY ("purchasedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
