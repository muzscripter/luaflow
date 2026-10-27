-- CreateEnum
CREATE TYPE "PlayerFeedbackStatus" AS ENUM ('NEW', 'REVIEWED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "analytics_settings" ADD COLUMN     "feedback_retention_days" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "player_feedback" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "environment" "AnalyticsEnvironment" NOT NULL,
    "feedback_key" VARCHAR(64) NOT NULL,
    "player_key" CHAR(32) NOT NULL,
    "session_id" VARCHAR(64),
    "category" VARCHAR(40) NOT NULL,
    "rating" SMALLINT,
    "body" VARCHAR(1000) NOT NULL,
    "properties" JSONB,
    "status" "PlayerFeedbackStatus" NOT NULL DEFAULT 'NEW',
    "place_version" INTEGER,
    "build" VARCHAR(40),
    "platform" VARCHAR(16),
    "country" CHAR(2),
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),
    "reviewed_by_id" UUID,

    CONSTRAINT "player_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_feedback_org_id_project_id_status_received_at_idx" ON "player_feedback"("org_id", "project_id", "status", "received_at" DESC);

-- CreateIndex
CREATE INDEX "player_feedback_project_id_player_key_received_at_idx" ON "player_feedback"("project_id", "player_key", "received_at");

-- CreateIndex
CREATE INDEX "player_feedback_project_id_received_at_idx" ON "player_feedback"("project_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "player_feedback_org_id_id_key" ON "player_feedback"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "player_feedback_project_id_feedback_key_key" ON "player_feedback"("project_id", "feedback_key");

-- AddForeignKey
ALTER TABLE "player_feedback" ADD CONSTRAINT "player_feedback_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "analytics_settings" ADD CONSTRAINT "analytics_settings_feedback_retention_chk"
  CHECK ("feedback_retention_days" BETWEEN 1 AND 365);
ALTER TABLE "player_feedback" ADD CONSTRAINT "player_feedback_rating_chk"
  CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
ALTER TABLE "player_feedback" ADD CONSTRAINT "player_feedback_body_chk"
  CHECK (length(btrim("body")) > 0);
ALTER TABLE "player_feedback" ADD CONSTRAINT "player_feedback_properties_chk"
  CHECK ("properties" IS NULL OR (jsonb_typeof("properties") = 'object' AND pg_column_size("properties") <= 4096));
-- A reviewer is recorded exactly when the item has been reviewed or archived by a person.
ALTER TABLE "player_feedback" ADD CONSTRAINT "player_feedback_reviewed_chk"
  CHECK (("reviewed_at" IS NULL) = ("reviewed_by_id" IS NULL));

ALTER TABLE "player_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "player_feedback" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "player_feedback"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "player_feedback" TO luaflow_app;
  END IF;
END
$$;
