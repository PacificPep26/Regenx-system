-- Use the Wolverine trade name for this existing pen SKU.
UPDATE "Product"
SET "name" = 'Wolverine Pen (BPC-157 + TB-500)'
WHERE "sku" = 'BPC-157-TB-500-PEN-20MG'
  AND "strength" = '20mg'
  AND "name" = 'BPC-157+TB-500 Pen';
