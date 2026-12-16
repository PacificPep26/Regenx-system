ALTER TABLE "Store" ADD COLUMN "warehouseKind" TEXT;
UPDATE "Store" SET "warehouseKind" = 'pen' WHERE "isWarehouse";
ALTER TABLE "WarehouseReceipt" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'pen';
DROP INDEX "WarehouseReceipt_inventoryOrderId_key";
CREATE UNIQUE INDEX "WarehouseReceipt_inventoryOrderId_kind_key" ON "WarehouseReceipt"("inventoryOrderId", "kind");
