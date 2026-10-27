-- CreateEnum
CREATE TYPE "MarketTier" AS ENUM ('HOT', 'WARM', 'COLD', 'DORMANT');

-- CreateTable
CREATE TABLE "market_universes" (
    "universe_id" VARCHAR(20) NOT NULL,
    "root_place_id" VARCHAR(20) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "creator_name" VARCHAR(100),
    "creator_type" VARCHAR(8),
    "genre" VARCHAR(60),
    "icon_url" TEXT,
    "roblox_created_at" TIMESTAMPTZ(3),
    "roblox_updated_at" TIMESTAMPTZ(3),
    "playing" INTEGER,
    "visits" BIGINT,
    "favorites" BIGINT,
    "up_votes" INTEGER,
    "down_votes" INTEGER,
    "tier" "MarketTier" NOT NULL DEFAULT 'COLD',
    "source" VARCHAR(16) NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "next_sample_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sampled_at" TIMESTAMPTZ(3),
    "avg_7" DOUBLE PRECISION,
    "prior_7" DOUBLE PRECISION,
    "coverage_7" DOUBLE PRECISION,
    "avg_28" DOUBLE PRECISION,
    "prior_28" DOUBLE PRECISION,
    "volatility" DOUBLE PRECISION,
    "scored_at" TIMESTAMPTZ(3),
    "hidden_at" TIMESTAMPTZ(3),
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_universes_pkey" PRIMARY KEY ("universe_id")
);

-- CreateTable
CREATE TABLE "market_samples" (
    "universe_id" VARCHAR(20) NOT NULL,
    "sampled_at" TIMESTAMPTZ(3) NOT NULL,
    "playing" INTEGER NOT NULL,
    "visits" BIGINT,

    CONSTRAINT "market_samples_pkey" PRIMARY KEY ("universe_id","sampled_at")
);

-- CreateTable
CREATE TABLE "market_chart_observations" (
    "id" UUID NOT NULL,
    "sort_id" VARCHAR(64) NOT NULL,
    "filters" VARCHAR(120) NOT NULL,
    "rank" INTEGER NOT NULL,
    "universe_id" VARCHAR(20) NOT NULL,
    "player_count" INTEGER,
    "is_sponsored" BOOLEAN NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "market_chart_observations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "market_universes_next_sample_at_idx" ON "market_universes"("next_sample_at");

-- CreateIndex
CREATE INDEX "market_universes_avg_7_idx" ON "market_universes"("avg_7");

-- CreateIndex
CREATE INDEX "market_samples_sampled_at_idx" ON "market_samples"("sampled_at");

-- CreateIndex
CREATE INDEX "market_chart_observations_sort_id_filters_observed_at_idx" ON "market_chart_observations"("sort_id", "filters", "observed_at" DESC);

-- CreateIndex
CREATE INDEX "market_chart_observations_universe_id_observed_at_idx" ON "market_chart_observations"("universe_id", "observed_at");

-- AddForeignKey
ALTER TABLE "market_samples" ADD CONSTRAINT "market_samples_universe_id_fkey" FOREIGN KEY ("universe_id") REFERENCES "market_universes"("universe_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_chart_observations" ADD CONSTRAINT "market_chart_observations_universe_id_fkey" FOREIGN KEY ("universe_id") REFERENCES "market_universes"("universe_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: global market tables hold public Roblox data only, no org_id, so no RLS
-- (listed in rls.int.test.ts RLS_EXEMPT). Ids must be numeric Roblox ids.
ALTER TABLE "market_universes" ADD CONSTRAINT "market_universes_universe_id_numeric"
  CHECK ("universe_id" ~ '^[1-9][0-9]{0,18}$');
ALTER TABLE "market_chart_observations" ADD CONSTRAINT "market_chart_observations_rank_positive"
  CHECK ("rank" > 0);
