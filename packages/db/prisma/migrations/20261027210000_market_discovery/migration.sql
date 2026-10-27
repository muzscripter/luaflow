-- AlterTable
ALTER TABLE "market_universes" ADD COLUMN     "avg_1" DOUBLE PRECISION,
ADD COLUMN     "avg_30" DOUBLE PRECISION,
ADD COLUMN     "creator_id" VARCHAR(20),
ADD COLUMN     "creator_listed_at" TIMESTAMPTZ(3),
ADD COLUMN     "first_playing" INTEGER,
ADD COLUMN     "max_players" INTEGER,
ADD COLUMN     "momentum" VARCHAR(16),
ADD COLUMN     "opportunity" DOUBLE PRECISION,
ADD COLUMN     "peak_at" TIMESTAMPTZ(3),
ADD COLUMN     "peak_playing" INTEGER,
ADD COLUMN     "prior_1" DOUBLE PRECISION,
ADD COLUMN     "prior_30" DOUBLE PRECISION,
ADD COLUMN     "related_at" TIMESTAMPTZ(3),
ADD COLUMN     "subgenre" VARCHAR(60),
ADD COLUMN     "thumbnail_url" TEXT,
ADD COLUMN     "visits_gain_1" BIGINT,
ADD COLUMN     "visits_gain_30" BIGINT,
ADD COLUMN     "visits_gain_7" BIGINT;

-- CreateTable
CREATE TABLE "market_daily" (
    "universe_id" VARCHAR(20) NOT NULL,
    "day" DATE NOT NULL,
    "avg" DOUBLE PRECISION NOT NULL,
    "peak" INTEGER NOT NULL,
    "low" INTEGER NOT NULL,
    "samples" INTEGER NOT NULL,
    "visits" BIGINT,

    CONSTRAINT "market_daily_pkey" PRIMARY KEY ("universe_id","day")
);

-- CreateTable
CREATE TABLE "market_related" (
    "universe_id" VARCHAR(20) NOT NULL,
    "related_id" VARCHAR(20) NOT NULL,
    "rank" INTEGER NOT NULL,
    "seen_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "market_related_pkey" PRIMARY KEY ("universe_id","related_id")
);

-- CreateTable
CREATE TABLE "market_saves" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "universe_id" VARCHAR(20) NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "playing_at_save" INTEGER,
    "avg_7_at_save" DOUBLE PRECISION,
    "visits_at_save" BIGINT,
    "note" VARCHAR(2000),
    "alerts" BOOLEAN NOT NULL DEFAULT true,
    "checked_at" TIMESTAMPTZ(3),

    CONSTRAINT "market_saves_pkey" PRIMARY KEY ("org_id","user_id","universe_id")
);

-- CreateTable
CREATE TABLE "market_lists" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_list_items" (
    "org_id" UUID NOT NULL,
    "list_id" UUID NOT NULL,
    "universe_id" VARCHAR(20) NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_list_items_pkey" PRIMARY KEY ("org_id","list_id","universe_id")
);

-- CreateTable
CREATE TABLE "market_alerts" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "universe_id" VARCHAR(20) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "message" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "market_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "market_saves_universe_id_idx" ON "market_saves"("universe_id");

-- CreateIndex
CREATE UNIQUE INDEX "market_lists_org_id_id_key" ON "market_lists"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "market_lists_org_id_user_id_name_key" ON "market_lists"("org_id", "user_id", "name");

-- CreateIndex
CREATE INDEX "market_alerts_org_id_user_id_created_at_idx" ON "market_alerts"("org_id", "user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "market_universes_opportunity_idx" ON "market_universes"("opportunity");

-- CreateIndex
CREATE INDEX "market_universes_first_seen_at_idx" ON "market_universes"("first_seen_at");

-- CreateIndex
CREATE INDEX "market_universes_creator_type_creator_id_idx" ON "market_universes"("creator_type", "creator_id");

-- AddForeignKey
ALTER TABLE "market_daily" ADD CONSTRAINT "market_daily_universe_id_fkey" FOREIGN KEY ("universe_id") REFERENCES "market_universes"("universe_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_related" ADD CONSTRAINT "market_related_universe_id_fkey" FOREIGN KEY ("universe_id") REFERENCES "market_universes"("universe_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_universe_id_fkey" FOREIGN KEY ("universe_id") REFERENCES "market_universes"("universe_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_lists" ADD CONSTRAINT "market_lists_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_lists" ADD CONSTRAINT "market_lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_list_items" ADD CONSTRAINT "market_list_items_org_id_list_id_fkey" FOREIGN KEY ("org_id", "list_id") REFERENCES "market_lists"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: saves, lists, list items and alerts are a member's own data inside one studio.
ALTER TABLE "market_saves" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "market_saves" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "market_saves"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
ALTER TABLE "market_lists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "market_lists" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "market_lists"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
ALTER TABLE "market_list_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "market_list_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "market_list_items"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());
ALTER TABLE "market_alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "market_alerts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "market_alerts"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

-- market_daily and market_related are global public data like market_samples (RLS_EXEMPT: no org_id).
ALTER TABLE "market_related" ADD CONSTRAINT "market_related_numeric"
  CHECK ("related_id" ~ '^[1-9][0-9]{0,18}$' AND "rank" > 0);
ALTER TABLE "market_list_items" ADD CONSTRAINT "market_list_items_numeric"
  CHECK ("universe_id" ~ '^[1-9][0-9]{0,18}$');
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_kind"
  CHECK ("kind" IN ('spike', 'drop', 'peak', 'milestone'));

-- Backfill from readings already stored: first and peak readings, and daily rollups.
UPDATE "market_universes" u SET
  "first_playing" = f.playing
FROM (
  SELECT DISTINCT ON (universe_id) universe_id, playing
  FROM "market_samples" ORDER BY universe_id, sampled_at ASC
) f
WHERE f.universe_id = u.universe_id;

UPDATE "market_universes" u SET
  "peak_playing" = p.playing, "peak_at" = p.sampled_at
FROM (
  SELECT DISTINCT ON (universe_id) universe_id, playing, sampled_at
  FROM "market_samples" ORDER BY universe_id, playing DESC, sampled_at ASC
) p
WHERE p.universe_id = u.universe_id;

INSERT INTO "market_daily" ("universe_id", "day", "avg", "peak", "low", "samples", "visits")
SELECT universe_id, (sampled_at AT TIME ZONE 'UTC')::date, avg(playing)::float8, max(playing),
       min(playing), count(*)::int, max(visits)
FROM "market_samples"
GROUP BY 1, 2
ON CONFLICT DO NOTHING;
