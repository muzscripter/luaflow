-- CreateEnum
CREATE TYPE "AgentBoardKind" AS ENUM ('FINDING', 'ASK');

-- CreateEnum
CREATE TYPE "AgentBoardStatus" AS ENUM ('OPEN', 'DONE');

-- AlterTable
ALTER TABLE "agent_answer_feedback" ADD COLUMN     "reason" VARCHAR(32);

-- AlterTable
ALTER TABLE "agent_runs" ADD COLUMN     "route_reason" VARCHAR(200);

-- AlterTable
ALTER TABLE "agents" ADD COLUMN     "created_by_agent_id" UUID,
ADD COLUMN     "daily_credit_cap" INTEGER,
ADD COLUMN     "starter_role" VARCHAR(32);

-- CreateTable
CREATE TABLE "agent_board_items" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "agent_id" UUID,
    "author_name" VARCHAR(100) NOT NULL,
    "kind" "AgentBoardKind" NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "for_agent_id" UUID,
    "status" "AgentBoardStatus" NOT NULL DEFAULT 'OPEN',
    "run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_board_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_daily_plans" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "run_id" UUID,
    "summary" VARCHAR(1000),
    "today" JSONB,
    "tomorrow" JSONB,
    "written_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_daily_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_board_items_org_id_project_id_created_at_idx" ON "agent_board_items"("org_id", "project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "agent_board_items_org_id_id_key" ON "agent_board_items"("org_id", "id");

-- CreateIndex
CREATE INDEX "agent_daily_plans_org_id_day_idx" ON "agent_daily_plans"("org_id", "day" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "agent_daily_plans_org_id_project_id_day_key" ON "agent_daily_plans"("org_id", "project_id", "day");

-- AddForeignKey
ALTER TABLE "agent_board_items" ADD CONSTRAINT "agent_board_items_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_board_items" ADD CONSTRAINT "agent_board_items_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_board_items" ADD CONSTRAINT "agent_board_items_org_id_agent_id_fkey" FOREIGN KEY ("org_id", "agent_id") REFERENCES "agents"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_daily_plans" ADD CONSTRAINT "agent_daily_plans_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_daily_plans" ADD CONSTRAINT "agent_daily_plans_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a thumbs-down reason is one of the four chips.
ALTER TABLE "agent_answer_feedback" ADD CONSTRAINT "agent_answer_feedback_reason_check"
  CHECK ("reason" IS NULL OR "reason" IN ('wrong_game', 'too_long', 'wrong_numbers', 'not_useful'));

-- Hand-written: tenant isolation like every other org-scoped table.
ALTER TABLE "agent_board_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_board_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_board_items"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "agent_daily_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_daily_plans" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_daily_plans"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_board_items" TO luaflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_daily_plans" TO luaflow_app;
  END IF;
END
$$;
