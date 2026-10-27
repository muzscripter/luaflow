-- CreateEnum
CREATE TYPE "AnalyticsEnvironment" AS ENUM ('LIVE', 'TEST');

-- CreateEnum
CREATE TYPE "AnalysisKind" AS ENUM ('QUERY', 'FUNNEL');

-- CreateEnum
CREATE TYPE "AnalysisVisibility" AS ENUM ('PRIVATE', 'STUDIO');

-- CreateEnum
CREATE TYPE "SegmentStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'CANCELED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ExperimentDecision" AS ENUM ('SHIP_VARIANT', 'KEEP_CONTROL', 'INCONCLUSIVE');

-- CreateEnum
CREATE TYPE "RemoteConfigType" AS ENUM ('BOOLEAN', 'NUMBER', 'STRING', 'JSON');

-- CreateEnum
CREATE TYPE "RemoteConfigStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AnomalyStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateTable
CREATE TABLE "analytics_ingest_keys" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "environment" "AnalyticsEnvironment" NOT NULL DEFAULT 'LIVE',
    "prefix" VARCHAR(24) NOT NULL,
    "secret_hash" BYTEA NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "analytics_ingest_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_settings" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "player_salt" BYTEA NOT NULL,
    "raw_retention_days" INTEGER NOT NULL DEFAULT 90,
    "sdk_version" VARCHAR(16),
    "first_event_at" TIMESTAMPTZ(3),
    "last_event_at" TIMESTAMPTZ(3),
    "last_test_event_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_settings_pkey" PRIMARY KEY ("org_id","project_id")
);

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "environment" "AnalyticsEnvironment" NOT NULL,
    "event_key" VARCHAR(64) NOT NULL,
    "category" VARCHAR(24) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "player_key" CHAR(32),
    "session_id" VARCHAR(64),
    "value" DOUBLE PRECISION,
    "currency" VARCHAR(40),
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "place_version" INTEGER,
    "build" VARCHAR(40),
    "platform" VARCHAR(16),
    "country" CHAR(2),
    "properties" JSONB,
    "sdk_version" VARCHAR(16),

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_players" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "player_key" CHAR(32) NOT NULL,
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "playtime_seconds" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "robux_spent" INTEGER NOT NULL DEFAULT 0,
    "country" CHAR(2),
    "platform" VARCHAR(16),
    "last_build" VARCHAR(40),
    "attributes" JSONB,

    CONSTRAINT "analytics_players_pkey" PRIMARY KEY ("project_id","player_key")
);

-- CreateTable
CREATE TABLE "analytics_player_days" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "player_key" CHAR(32) NOT NULL,
    "cohort_day" DATE NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "playtime_seconds" INTEGER NOT NULL DEFAULT 0,
    "events" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "robux_spent" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "analytics_player_days_pkey" PRIMARY KEY ("project_id","day","player_key")
);

-- CreateTable
CREATE TABLE "analytics_ingest_rejections" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "hour" TIMESTAMPTZ(3) NOT NULL,
    "reason" VARCHAR(64) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "sample" JSONB,
    "last_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_ingest_rejections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_analyses" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "kind" "AnalysisKind" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "definition" JSONB NOT NULL,
    "visibility" "AnalysisVisibility" NOT NULL DEFAULT 'STUDIO',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "saved_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboards" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "widgets" JSONB NOT NULL,
    "visibility" "AnalysisVisibility" NOT NULL DEFAULT 'STUDIO',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "dashboards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "segments" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "definition" JSONB NOT NULL,
    "status" "SegmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_size" INTEGER,
    "last_estimated_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "segment_snapshots" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "segment_id" UUID NOT NULL,
    "definition" JSONB NOT NULL,
    "size" INTEGER NOT NULL,
    "taken_by_id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "segment_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiments" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(1000),
    "hypothesis" VARCHAR(1000),
    "status" "ExperimentStatus" NOT NULL DEFAULT 'DRAFT',
    "target_build" VARCHAR(40),
    "segment_id" UUID,
    "enrollment_percent" INTEGER NOT NULL DEFAULT 100,
    "primary_metric" VARCHAR(64) NOT NULL,
    "guardrail_metrics" TEXT[],
    "planned_mde" DOUBLE PRECISION,
    "planned_start_at" TIMESTAMPTZ(3),
    "planned_end_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "decision" "ExperimentDecision",
    "decision_variant" VARCHAR(40),
    "decision_note" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_variants" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "is_control" BOOLEAN NOT NULL DEFAULT false,
    "allocation" INTEGER NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "experiment_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_exposures" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "player_key" CHAR(32) NOT NULL,
    "variant_key" VARCHAR(40) NOT NULL,
    "first_exposed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "experiment_exposures_pkey" PRIMARY KEY ("experiment_id","player_key")
);

-- CreateTable
CREATE TABLE "remote_configs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "description" VARCHAR(500),
    "value_type" "RemoteConfigType" NOT NULL,
    "default_value" JSONB NOT NULL,
    "constraints" JSONB,
    "test_value" JSONB,
    "status" "RemoteConfigStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "remote_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remote_config_rules" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "config_id" UUID NOT NULL,
    "priority" INTEGER NOT NULL,
    "segment_id" UUID,
    "rollout_percent" INTEGER NOT NULL DEFAULT 100,
    "value" JSONB NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "remote_config_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remote_config_versions" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "config_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "note" VARCHAR(300),
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remote_config_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_anomalies" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "day" DATE NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "expected" DOUBLE PRECISION NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "direction" VARCHAR(8) NOT NULL,
    "status" "AnomalyStatus" NOT NULL DEFAULT 'OPEN',
    "detected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_anomalies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analytics_ingest_keys_org_id_project_id_idx" ON "analytics_ingest_keys"("org_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_ingest_keys_secret_hash_key" ON "analytics_ingest_keys"("secret_hash");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_ingest_keys_org_id_id_key" ON "analytics_ingest_keys"("org_id", "id");

-- CreateIndex
CREATE INDEX "analytics_events_org_id_project_id_environment_occurred_at_idx" ON "analytics_events"("org_id", "project_id", "environment", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "analytics_events_project_id_category_name_occurred_at_idx" ON "analytics_events"("project_id", "category", "name", "occurred_at");

-- CreateIndex
CREATE INDEX "analytics_events_project_id_player_key_occurred_at_idx" ON "analytics_events"("project_id", "player_key", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_events_project_id_event_key_key" ON "analytics_events"("project_id", "event_key");

-- CreateIndex
CREATE INDEX "analytics_players_org_id_project_id_first_seen_at_idx" ON "analytics_players"("org_id", "project_id", "first_seen_at");

-- CreateIndex
CREATE INDEX "analytics_players_org_id_project_id_last_seen_at_idx" ON "analytics_players"("org_id", "project_id", "last_seen_at");

-- CreateIndex
CREATE INDEX "analytics_player_days_org_id_project_id_cohort_day_day_idx" ON "analytics_player_days"("org_id", "project_id", "cohort_day", "day");

-- CreateIndex
CREATE INDEX "analytics_ingest_rejections_org_id_project_id_hour_idx" ON "analytics_ingest_rejections"("org_id", "project_id", "hour" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_ingest_rejections_project_id_hour_reason_key" ON "analytics_ingest_rejections"("project_id", "hour", "reason");

-- CreateIndex
CREATE INDEX "saved_analyses_org_id_project_id_kind_idx" ON "saved_analyses"("org_id", "project_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "saved_analyses_org_id_id_key" ON "saved_analyses"("org_id", "id");

-- CreateIndex
CREATE INDEX "dashboards_org_id_project_id_idx" ON "dashboards"("org_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "dashboards_org_id_id_key" ON "dashboards"("org_id", "id");

-- CreateIndex
CREATE INDEX "segments_org_id_project_id_status_idx" ON "segments"("org_id", "project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "segments_org_id_id_key" ON "segments"("org_id", "id");

-- CreateIndex
CREATE INDEX "segment_snapshots_org_id_segment_id_taken_at_idx" ON "segment_snapshots"("org_id", "segment_id", "taken_at" DESC);

-- CreateIndex
CREATE INDEX "experiments_org_id_project_id_status_idx" ON "experiments"("org_id", "project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "experiments_org_id_id_key" ON "experiments"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "experiments_project_id_key_key" ON "experiments"("project_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_variants_experiment_id_key_key" ON "experiment_variants"("experiment_id", "key");

-- CreateIndex
CREATE INDEX "experiment_exposures_org_id_experiment_id_variant_key_idx" ON "experiment_exposures"("org_id", "experiment_id", "variant_key");

-- CreateIndex
CREATE INDEX "remote_configs_org_id_project_id_status_idx" ON "remote_configs"("org_id", "project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "remote_configs_org_id_id_key" ON "remote_configs"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "remote_configs_project_id_key_key" ON "remote_configs"("project_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "remote_config_rules_config_id_priority_key" ON "remote_config_rules"("config_id", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "remote_config_versions_config_id_version_key" ON "remote_config_versions"("config_id", "version");

-- CreateIndex
CREATE INDEX "analytics_anomalies_org_id_project_id_status_day_idx" ON "analytics_anomalies"("org_id", "project_id", "status", "day" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_anomalies_project_id_source_metric_day_key" ON "analytics_anomalies"("project_id", "source", "metric", "day");

-- AddForeignKey
ALTER TABLE "analytics_ingest_keys" ADD CONSTRAINT "analytics_ingest_keys_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_settings" ADD CONSTRAINT "analytics_settings_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_players" ADD CONSTRAINT "analytics_players_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_player_days" ADD CONSTRAINT "analytics_player_days_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_ingest_rejections" ADD CONSTRAINT "analytics_ingest_rejections_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_analyses" ADD CONSTRAINT "saved_analyses_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "segments" ADD CONSTRAINT "segments_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "segment_snapshots" ADD CONSTRAINT "segment_snapshots_org_id_segment_id_fkey" FOREIGN KEY ("org_id", "segment_id") REFERENCES "segments"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_org_id_segment_id_fkey" FOREIGN KEY ("org_id", "segment_id") REFERENCES "segments"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_variants" ADD CONSTRAINT "experiment_variants_org_id_experiment_id_fkey" FOREIGN KEY ("org_id", "experiment_id") REFERENCES "experiments"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_exposures" ADD CONSTRAINT "experiment_exposures_org_id_experiment_id_fkey" FOREIGN KEY ("org_id", "experiment_id") REFERENCES "experiments"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_configs" ADD CONSTRAINT "remote_configs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_config_rules" ADD CONSTRAINT "remote_config_rules_org_id_config_id_fkey" FOREIGN KEY ("org_id", "config_id") REFERENCES "remote_configs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_config_rules" ADD CONSTRAINT "remote_config_rules_org_id_segment_id_fkey" FOREIGN KEY ("org_id", "segment_id") REFERENCES "segments"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_config_versions" ADD CONSTRAINT "remote_config_versions_org_id_config_id_fkey" FOREIGN KEY ("org_id", "config_id") REFERENCES "remote_configs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_anomalies" ADD CONSTRAINT "analytics_anomalies_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "analytics_settings" ADD CONSTRAINT "analytics_settings_retention_chk"
  CHECK ("raw_retention_days" BETWEEN 7 AND 400);
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_category_chk" CHECK (
  "category" IN ('session_start', 'session_end', 'design', 'progression', 'resource',
                 'purchase', 'error', 'performance', 'funnel', 'exposure')
);
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_properties_chk"
  CHECK ("properties" IS NULL OR (jsonb_typeof("properties") = 'object' AND pg_column_size("properties") <= 4096));
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_enrollment_chk"
  CHECK ("enrollment_percent" BETWEEN 1 AND 100);
ALTER TABLE "experiment_variants" ADD CONSTRAINT "experiment_variants_allocation_chk"
  CHECK ("allocation" BETWEEN 1 AND 100);
ALTER TABLE "remote_config_rules" ADD CONSTRAINT "remote_config_rules_rollout_chk"
  CHECK ("rollout_percent" BETWEEN 1 AND 100);
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_widgets_chk" CHECK (jsonb_typeof("widgets") = 'array');

DO $$
DECLARE
  t text;
BEGIN
  -- analytics_ingest_keys is read by hash before a tenant is known, like studio_tokens: no RLS.
  FOREACH t IN ARRAY ARRAY[
    'analytics_settings', 'analytics_events', 'analytics_players', 'analytics_player_days',
    'analytics_ingest_rejections', 'saved_analyses', 'dashboards', 'segments',
    'segment_snapshots', 'experiments', 'experiment_variants', 'experiment_exposures',
    'remote_configs', 'remote_config_rules', 'remote_config_versions', 'analytics_anomalies'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())',
      t
    );
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "analytics_ingest_keys", "analytics_settings", "analytics_events", "analytics_players",
      "analytics_player_days", "analytics_ingest_rejections", "saved_analyses", "dashboards",
      "segments", "segment_snapshots", "experiments", "experiment_variants",
      "experiment_exposures", "remote_configs", "remote_config_rules", "remote_config_versions",
      "analytics_anomalies"
    TO luaflow_app;
  END IF;
END
$$;
