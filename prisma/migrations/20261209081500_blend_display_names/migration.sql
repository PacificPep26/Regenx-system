-- Standardize the display prefix without changing the SKU or product identifiers.
UPDATE "Product"
SET "name" = 'GLOW ' || regexp_replace(btrim("name"), '^glow[[:space:]]*', '', 'i')
WHERE "sourceCode" IN ('BBG70', 'GLOW70')
  AND "strength" = '70mg'
  AND btrim("name") ~* '^(glow[[:space:]]*)?[(]'
  AND "name" !~ '^GLOW [(]';

UPDATE "Product"
SET "name" = 'KLOW ' || regexp_replace(btrim("name"), '^klow[[:space:]]*', '', 'i')
WHERE "sourceCode" = 'KLOW80'
  AND "strength" = '80mg'
  AND btrim("name") ~* '^(klow[[:space:]]*)?[(]'
  AND "name" !~ '^KLOW [(]';
