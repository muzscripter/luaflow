-- Market theme tags (and the description they come from) and the daily AI trend cards.
-- AlterTable
ALTER TABLE "market_universes" ADD COLUMN     "description" VARCHAR(1000),
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "market_trend_briefs" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "model" VARCHAR(64) NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "cards" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_trend_briefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "market_trend_briefs_day_key" ON "market_trend_briefs"("day");

-- CreateIndex
CREATE INDEX "market_universes_tags_idx" ON "market_universes" USING GIN ("tags");

