-- AlterTable
ALTER TABLE "segments" ADD COLUMN     "last_active_matching" INTEGER,
ADD COLUMN     "last_active_players" INTEGER;

-- CreateIndex
CREATE INDEX "segments_org_id_status_last_estimated_at_idx" ON "segments"("org_id", "status", "last_estimated_at");

-- Hand-written: cached counts are never negative. Small table, so the check is cheap.
ALTER TABLE "segments" ADD CONSTRAINT "segments_cached_counts_check" CHECK (
  ("last_size" IS NULL OR "last_size" >= 0)
  AND ("last_active_matching" IS NULL OR "last_active_matching" >= 0)
  AND ("last_active_players" IS NULL OR "last_active_players" >= 0)
);
