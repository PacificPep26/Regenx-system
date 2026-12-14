-- CreateEnum
CREATE TYPE "WarehouseSaleStatus" AS ENUM ('PAID_REPORTED', 'CONFIRMED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "isWarehouse" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WarehouseReceipt" (
    "id" TEXT NOT NULL,
    "inventoryOrderId" TEXT NOT NULL,
    "receivedById" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "WarehouseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseSale" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "WarehouseSaleStatus" NOT NULL DEFAULT 'PAID_REPORTED',
    "subtotalCents" INTEGER NOT NULL,
    "feeCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "WarehouseSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseSaleItem" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,

    CONSTRAINT "WarehouseSaleItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseReceipt_inventoryOrderId_key" ON "WarehouseReceipt"("inventoryOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseSale_number_key" ON "WarehouseSale"("number");

-- CreateIndex
CREATE INDEX "WarehouseSale_status_createdAt_idx" ON "WarehouseSale"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "WarehouseSaleItem" ADD CONSTRAINT "WarehouseSaleItem_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "WarehouseSale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
