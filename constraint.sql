CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Reservation" DROP CONSTRAINT IF EXISTS reservation_overlap_exclude;
ALTER TABLE "Reservation" ADD CONSTRAINT reservation_overlap_exclude 
EXCLUDE USING gist ("tableId" WITH =, tstzrange("startTime", "endTime") WITH &&) 
WHERE ("status" IN ('PENDING', 'CONFIRMED'));
