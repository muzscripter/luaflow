-- Snapshot favorites and likes with each reading (CCU + visits already stored).
ALTER TABLE "market_samples" ADD COLUMN "favorites" BIGINT,
ADD COLUMN "up_votes" INTEGER,
ADD COLUMN "down_votes" INTEGER;

-- Ranking indexes for discover/finder sorts (top CCU, 24h/7d growth, visit gains, new).
CREATE INDEX "market_universes_is_demo_hidden_at_playing_idx" ON "market_universes"("is_demo", "hidden_at", "playing");
CREATE INDEX "market_universes_is_demo_hidden_at_avg_1_idx" ON "market_universes"("is_demo", "hidden_at", "avg_1");
CREATE INDEX "market_universes_is_demo_hidden_at_avg_7_idx" ON "market_universes"("is_demo", "hidden_at", "avg_7");
CREATE INDEX "market_universes_is_demo_hidden_at_visits_gain_1_idx" ON "market_universes"("is_demo", "hidden_at", "visits_gain_1");
CREATE INDEX "market_universes_is_demo_hidden_at_visits_gain_7_idx" ON "market_universes"("is_demo", "hidden_at", "visits_gain_7");
CREATE INDEX "market_universes_is_demo_hidden_at_roblox_created_at_idx" ON "market_universes"("is_demo", "hidden_at", "roblox_created_at");
