-- CreateEnum
CREATE TYPE "AgentTemplate" AS ENUM ('STUDIO_WATCHER', 'RELEASE_GUARD', 'AUDIT_ON_UPLOAD', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AgentSchedule" AS ENUM ('NONE', 'HOURLY', 'DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "AgentTrigger" AS ENUM ('MANUAL', 'SCHEDULE', 'AUDIT_UPLOAD', 'QUESTION');

-- CreateEnum
CREATE TYPE "AgentStepKind" AS ENUM ('MODEL', 'TOOL', 'PROPOSAL');

-- CreateEnum
CREATE TYPE "ToolDecision" AS ENUM ('ALLOWED', 'DENIED');

-- AlterTable
ALTER TABLE "task_drafts" ADD COLUMN     "agent_run_id" UUID;

-- CreateTable
CREATE TABLE "agents" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "template" "AgentTemplate" NOT NULL,
    "project_id" UUID,
    "instructions" VARCHAR(2000) NOT NULL,
    "reads" TEXT[],
    "can_propose" BOOLEAN NOT NULL DEFAULT false,
    "schedule" "AgentSchedule" NOT NULL DEFAULT 'NONE',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "last_run_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "agent_id" UUID,
    "project_id" UUID,
    "trigger" "AgentTrigger" NOT NULL,
    "question" VARCHAR(1000),
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "headline" VARCHAR(200),
    "conclusion" VARCHAR(4000),
    "next_proposals" TEXT[],
    "confidence" "Confidence",
    "model" VARCHAR(64),
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "tool_calls" INTEGER NOT NULL DEFAULT 0,
    "proposals" INTEGER NOT NULL DEFAULT 0,
    "error_message" VARCHAR(500),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_run_steps" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "index" INTEGER NOT NULL,
    "kind" "AgentStepKind" NOT NULL,
    "tool_name" VARCHAR(64),
    "decision" "ToolDecision",
    "input_summary" JSONB,
    "output_summary" VARCHAR(500),
    "is_error" BOOLEAN NOT NULL DEFAULT false,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_run_steps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agents_org_id_enabled_schedule_idx" ON "agents"("org_id", "enabled", "schedule");

-- CreateIndex
CREATE UNIQUE INDEX "agents_org_id_id_key" ON "agents"("org_id", "id");

-- CreateIndex
CREATE INDEX "agent_runs_org_id_created_at_idx" ON "agent_runs"("org_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "agent_runs_agent_id_created_at_idx" ON "agent_runs"("agent_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "agent_runs_org_id_id_key" ON "agent_runs"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_run_steps_run_id_index_key" ON "agent_run_steps"("run_id", "index");

-- CreateIndex
CREATE INDEX "task_drafts_agent_run_id_idx" ON "task_drafts"("agent_run_id");

-- AddForeignKey
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_agent_run_id_fkey" FOREIGN KEY ("agent_run_id") REFERENCES "agent_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_run_steps" ADD CONSTRAINT "agent_run_steps_org_id_run_id_fkey" FOREIGN KEY ("org_id", "run_id") REFERENCES "agent_runs"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "agents" ADD CONSTRAINT "agents_name_chk" CHECK (length(btrim("name")) > 0);
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_finished_chk" CHECK (
  ("status" IN ('QUEUED', 'RUNNING') AND "finished_at" IS NULL)
  OR ("status" NOT IN ('QUEUED', 'RUNNING') AND "finished_at" IS NOT NULL)
);
-- A question run carries its question; other runs come from an agent, which may be deleted later.
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_origin_chk" CHECK (
  ("trigger" = 'QUESTION') = ("question" IS NOT NULL)
);
ALTER TABLE "agent_run_steps" ADD CONSTRAINT "agent_run_steps_index_chk" CHECK ("index" >= 0);
ALTER TABLE "agent_run_steps" ADD CONSTRAINT "agent_run_steps_tool_chk" CHECK (
  ("kind" = 'MODEL') = ("tool_name" IS NULL AND "decision" IS NULL)
);

ALTER TABLE "agents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agents"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "agent_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_runs"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "agent_run_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_run_steps" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_run_steps"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agents", "agent_runs", "agent_run_steps" TO luaflow_app;
  END IF;
END
$$;
