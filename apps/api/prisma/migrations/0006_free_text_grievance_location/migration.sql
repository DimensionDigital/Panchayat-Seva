-- Complaint locations may be typed. Catalog IDs stay optional when a place is not in the sample hierarchy.

ALTER TABLE "grievances" DROP CONSTRAINT "grievances_village_id_fkey";

ALTER TABLE "grievances" ALTER COLUMN "district_id" DROP NOT NULL;
ALTER TABLE "grievances" ALTER COLUMN "block_id" DROP NOT NULL;
ALTER TABLE "grievances" ALTER COLUMN "gram_panchayat_id" DROP NOT NULL;
ALTER TABLE "grievances" ALTER COLUMN "village_id" DROP NOT NULL;

ALTER TABLE "grievances" ADD COLUMN "location_district" TEXT NOT NULL DEFAULT '';
ALTER TABLE "grievances" ADD COLUMN "location_block" TEXT NOT NULL DEFAULT '';
ALTER TABLE "grievances" ADD COLUMN "location_gram_panchayat" TEXT NOT NULL DEFAULT '';
ALTER TABLE "grievances" ADD COLUMN "location_village" TEXT NOT NULL DEFAULT '';

UPDATE "grievances" AS grievance
SET
  "location_district" = COALESCE((SELECT "name_en" FROM "districts" WHERE "id" = grievance."district_id"), ''),
  "location_block" = COALESCE((SELECT "name_en" FROM "blocks" WHERE "id" = grievance."block_id"), ''),
  "location_gram_panchayat" = COALESCE((SELECT "name_en" FROM "gram_panchayats" WHERE "id" = grievance."gram_panchayat_id"), ''),
  "location_village" = COALESCE((SELECT "name_en" FROM "villages" WHERE "id" = grievance."village_id"), '');

ALTER TABLE "grievances"
  ADD CONSTRAINT "grievances_village_id_fkey"
  FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
