-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('PLANNED', 'RUNNING', 'ENDED', 'CANCELED');

-- AlterEnum
ALTER TYPE "TaskDraftKind" ADD VALUE 'WORK_PLAN';

-- AlterTable
ALTER TABLE "agent_runs" ADD COLUMN     "sources" JSONB;

-- AlterTable
ALTER TABLE "conversation_messages" ADD COLUMN     "rewound_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "model" VARCHAR(64);

-- AlterTable
ALTER TABLE "task_drafts" ADD COLUMN     "created_task_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "conversation_checkpoints" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "notes" VARCHAR(2000),
    "compacted_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_checkpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_observations" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "granularity" VARCHAR(16) NOT NULL,
    "breakdown" VARCHAR(300) NOT NULL DEFAULT '',
    "bucket_time" TIMESTAMPTZ(3) NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "status" VARCHAR(32),
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "metric_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_fetches" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "granularity" VARCHAR(16) NOT NULL,
    "kind" VARCHAR(16) NOT NULL DEFAULT 'series',
    "range_start" TIMESTAMPTZ(3) NOT NULL,
    "range_end" TIMESTAMPTZ(3) NOT NULL,
    "outcome" VARCHAR(16) NOT NULL,
    "error_message" VARCHAR(500),
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "metric_fetches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_webhooks" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "auth_tag" BYTEA NOT NULL,
    "encrypted_data_key" BYTEA NOT NULL,
    "kms_key_id" VARCHAR(256) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_received_at" TIMESTAMPTZ(3),

    CONSTRAINT "analytics_webhooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_webhook_events" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "notification_id" VARCHAR(100) NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "event_time" TIMESTAMPTZ(3),
    "payload" JSONB,
    "outcome" VARCHAR(32) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_plans" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "goal" VARCHAR(500),
    "channel" VARCHAR(60),
    "status" "CampaignStatus" NOT NULL DEFAULT 'PLANNED',
    "budget" DECIMAL(12,2),
    "currency" VARCHAR(8) NOT NULL DEFAULT 'USD',
    "starts_on" DATE,
    "ends_on" DATE,
    "spend" DECIMAL(12,2),
    "impressions" INTEGER,
    "clicks" INTEGER,
    "plays" INTEGER,
    "notes" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaign_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversation_checkpoints_conversation_id_created_at_idx" ON "conversation_checkpoints"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "metric_observations_project_id_metric_bucket_time_idx" ON "metric_observations"("project_id", "metric", "bucket_time");

-- CreateIndex
CREATE UNIQUE INDEX "metric_observations_org_id_project_id_metric_granularity_br_key" ON "metric_observations"("org_id", "project_id", "metric", "granularity", "breakdown", "bucket_time");

-- CreateIndex
CREATE UNIQUE INDEX "metric_fetches_org_id_project_id_metric_granularity_kind_key" ON "metric_fetches"("org_id", "project_id", "metric", "granularity", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_webhooks_org_id_id_key" ON "analytics_webhooks"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_webhooks_org_id_project_id_key" ON "analytics_webhooks"("org_id", "project_id");

-- CreateIndex
CREATE INDEX "analytics_webhook_events_org_id_received_at_idx" ON "analytics_webhook_events"("org_id", "received_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_webhook_events_project_id_notification_id_key" ON "analytics_webhook_events"("project_id", "notification_id");

-- CreateIndex
CREATE INDEX "campaign_plans_org_id_project_id_created_at_idx" ON "campaign_plans"("org_id", "project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "campaign_plans_org_id_id_key" ON "campaign_plans"("org_id", "id");

-- AddForeignKey
ALTER TABLE "conversation_checkpoints" ADD CONSTRAINT "conversation_checkpoints_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observations" ADD CONSTRAINT "metric_observations_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_fetches" ADD CONSTRAINT "metric_fetches_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_webhooks" ADD CONSTRAINT "analytics_webhooks_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_webhook_events" ADD CONSTRAINT "analytics_webhook_events_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_plans" ADD CONSTRAINT "campaign_plans_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "conversation_checkpoints" ADD CONSTRAINT "conversation_checkpoints_label_chk" CHECK (length(btrim("label")) > 0);
ALTER TABLE "metric_observations" ADD CONSTRAINT "metric_observations_value_chk" CHECK ("value" = "value" AND "value" <> 'Infinity'::float8 AND "value" <> '-Infinity'::float8);
ALTER TABLE "metric_fetches" ADD CONSTRAINT "metric_fetches_outcome_chk" CHECK ("outcome" IN ('OK', 'EMPTY', 'UNAVAILABLE', 'ERROR'));
ALTER TABLE "metric_fetches" ADD CONSTRAINT "metric_fetches_kind_chk" CHECK ("kind" IN ('series', 'benchmark'));
ALTER TABLE "campaign_plans" ADD CONSTRAINT "campaign_plans_name_chk" CHECK (length(btrim("name")) > 0);
ALTER TABLE "campaign_plans" ADD CONSTRAINT "campaign_plans_numbers_chk" CHECK (
  ("budget" IS NULL OR "budget" >= 0) AND ("spend" IS NULL OR "spend" >= 0)
  AND ("impressions" IS NULL OR "impressions" >= 0) AND ("clicks" IS NULL OR "clicks" >= 0)
  AND ("plays" IS NULL OR "plays" >= 0)
);
ALTER TABLE "campaign_plans" ADD CONSTRAINT "campaign_plans_dates_chk" CHECK (
  "starts_on" IS NULL OR "ends_on" IS NULL OR "ends_on" >= "starts_on"
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conversation_checkpoints', 'metric_observations', 'metric_fetches',
    'analytics_webhooks', 'analytics_webhook_events', 'campaign_plans']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO luaflow_app', t);
    END IF;
  END LOOP;
END
$$;
