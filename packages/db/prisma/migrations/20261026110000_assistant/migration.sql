-- CreateEnum
CREATE TYPE "UpdateCadence" AS ENUM ('WEEKLY', 'BIWEEKLY', 'MONTHLY', 'IRREGULAR');

-- CreateEnum
CREATE TYPE "FeedbackSource" AS ENUM ('DISCORD', 'ROBLOX', 'SURVEY', 'SOCIAL', 'PLAYTEST', 'OTHER');

-- CreateEnum
CREATE TYPE "AssistantTask" AS ENUM ('UPDATE_PLAN', 'FEEDBACK_THEMES', 'MONETIZATION_REVIEW', 'RETENTION_IDEAS', 'PLAYER_NOTES', 'QUESTION');

-- CreateTable
CREATE TABLE "game_profiles" (
    "project_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "genre" VARCHAR(100),
    "audience" VARCHAR(300),
    "core_loop" VARCHAR(1000),
    "goals" VARCHAR(1000),
    "monetization_notes" VARCHAR(1000),
    "update_cadence" "UpdateCadence",
    "next_update_at" DATE,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_profiles_pkey" PRIMARY KEY ("project_id")
);

-- CreateTable
CREATE TABLE "assistant_settings" (
    "org_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "share_feedback" BOOLEAN NOT NULL DEFAULT true,
    "share_audit_facts" BOOLEAN NOT NULL DEFAULT true,
    "monthly_run_limit" INTEGER NOT NULL DEFAULT 60,
    "player_note_style" VARCHAR(300),
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assistant_settings_pkey" PRIMARY KEY ("org_id")
);

-- CreateTable
CREATE TABLE "feedback_items" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "source" "FeedbackSource" NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "body_hash" VARCHAR(64) NOT NULL,
    "received_on" DATE,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedback_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_runs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "task" "AssistantTask" NOT NULL,
    "question" VARCHAR(1000),
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "input_summary" JSONB,
    "output" JSONB,
    "model" VARCHAR(64),
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "rating" INTEGER,
    "error_message" VARCHAR(500),
    "requested_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "assistant_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "game_profiles_org_id_project_id_key" ON "game_profiles"("org_id", "project_id");

-- CreateIndex
CREATE INDEX "feedback_items_org_id_project_id_created_at_idx" ON "feedback_items"("org_id", "project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "feedback_items_org_id_id_key" ON "feedback_items"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_items_project_id_body_hash_key" ON "feedback_items"("project_id", "body_hash");

-- CreateIndex
CREATE INDEX "assistant_runs_org_id_created_at_idx" ON "assistant_runs"("org_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "assistant_runs_project_id_task_created_at_idx" ON "assistant_runs"("project_id", "task", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "assistant_runs_org_id_id_key" ON "assistant_runs"("org_id", "id");

-- AddForeignKey
ALTER TABLE "game_profiles" ADD CONSTRAINT "game_profiles_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_runs" ADD CONSTRAINT "assistant_runs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── hand-written ─────────────

ALTER TABLE "assistant_runs" ADD CONSTRAINT "assistant_runs_rating_chk" CHECK ("rating" IS NULL OR "rating" IN (-1, 1));
ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_limit_chk" CHECK ("monthly_run_limit" BETWEEN 0 AND 10000);

-- Tenant isolation, as for every other org-scoped table.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['game_profiles', 'assistant_settings', 'feedback_items', 'assistant_runs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())',
      t
    );
  END LOOP;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "game_profiles", "assistant_settings", "feedback_items", "assistant_runs"
    TO luaflow_app;
  END IF;
END
$$;
