-- AlterTable
ALTER TABLE "market_universes" ADD COLUMN     "group_links" JSONB,
ADD COLUMN     "group_members" INTEGER,
ADD COLUMN     "links" JSONB,
ADD COLUMN     "pass_count" INTEGER,
ADD COLUMN     "pass_max_price" INTEGER,
ADD COLUMN     "pass_median_price" INTEGER,
ADD COLUMN     "pass_min_price" INTEGER,
ADD COLUMN     "profiled_at" TIMESTAMPTZ(3);

-- Hand-written: stored link lists are JSON arrays.
ALTER TABLE "market_universes" ADD CONSTRAINT "market_universes_links_array"
  CHECK ((links IS NULL OR jsonb_typeof(links) = 'array') AND (group_links IS NULL OR jsonb_typeof(group_links) = 'array'));
