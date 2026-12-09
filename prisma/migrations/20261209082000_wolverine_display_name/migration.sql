-- Update the display name for the three Wolverine vial strengths.
UPDATE "Product"
SET "name" = 'Wolverine (BPC-157 + TB-500)'
WHERE lower(btrim("name")) = 'wolverine'
  AND ("sourceCode", "strength") IN (('BB10', '10mg'), ('BB20', '20mg'), ('BB30', '30mg'));
