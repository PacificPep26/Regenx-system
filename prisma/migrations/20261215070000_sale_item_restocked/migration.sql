ALTER TABLE "WarehouseSaleItem" ADD COLUMN "restockedAt" TIMESTAMP(3);
-- sales already closed: their lines are closed too
UPDATE "WarehouseSaleItem" i SET "restockedAt" = s."restockedAt" FROM "WarehouseSale" s WHERE s.id = i."saleId" AND s."restockedAt" IS NOT NULL;
