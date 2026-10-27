-- CreateEnum
CREATE TYPE "TaskDraftKind" AS ENUM ('TASK', 'TASK_UPDATE', 'RELEASE_PLAN', 'EVENT_PLAN');

-- CreateEnum
CREATE TYPE "LiveOpsEventStatus" AS ENUM ('PLANNED', 'COMPLETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "ConversationTitleSource" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "ConversationRole" AS ENUM ('USER', 'ASSISTANT');

-- AlterTable
ALTER TABLE "agent_runs" ADD COLUMN     "conversation_id" UUID,
ADD COLUMN     "peak_input_tokens" INTEGER;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "notes" VARCHAR(10000);

-- AlterTable
ALTER TABLE "task_drafts" ADD COLUMN     "event_id" UUID,
ADD COLUMN     "kind" "TaskDraftKind" NOT NULL DEFAULT 'TASK',
ADD COLUMN     "payload" JSONB,
ADD COLUMN     "target_task_id" UUID;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "event_id" UUID;

-- CreateTable
CREATE TABLE "liveops_events" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID,
    "release_id" UUID,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(5000),
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "owner_id" UUID,
    "promotion_plan" VARCHAR(5000),
    "review" VARCHAR(5000),
    "status" "LiveOpsEventStatus" NOT NULL DEFAULT 'PLANNED',
    "remind_before_minutes" INTEGER,
    "reminded_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "liveops_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(80),
    "title_source" "ConversationTitleSource" NOT NULL DEFAULT 'AUTO',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "project_id" UUID,
    "release_id" UUID,
    "event_id" UUID,
    "notes" VARCHAR(2000),
    "compacted_count" INTEGER NOT NULL DEFAULT 0,
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_messages" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "role" "ConversationRole" NOT NULL,
    "text" VARCHAR(8000) NOT NULL,
    "run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "liveops_events_org_id_starts_at_idx" ON "liveops_events"("org_id", "starts_at");

-- CreateIndex
CREATE INDEX "liveops_events_status_reminded_at_starts_at_idx" ON "liveops_events"("status", "reminded_at", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "liveops_events_org_id_id_key" ON "liveops_events"("org_id", "id");

-- CreateIndex
CREATE INDEX "conversations_org_id_user_id_pinned_last_message_at_idx" ON "conversations"("org_id", "user_id", "pinned", "last_message_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_org_id_id_key" ON "conversations"("org_id", "id");

-- CreateIndex
CREATE INDEX "conversation_messages_conversation_id_created_at_idx" ON "conversation_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "tasks_org_id_event_id_idx" ON "tasks"("org_id", "event_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_event_id_fkey" FOREIGN KEY ("org_id", "event_id") REFERENCES "liveops_events"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_org_id_release_id_fkey" FOREIGN KEY ("org_id", "release_id") REFERENCES "releases"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_org_id_release_id_fkey" FOREIGN KEY ("org_id", "release_id") REFERENCES "releases"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_org_id_event_id_fkey" FOREIGN KEY ("org_id", "event_id") REFERENCES "liveops_events"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_name_chk" CHECK (length(btrim("name")) > 0);
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_window_chk" CHECK ("ends_at" > "starts_at");
ALTER TABLE "liveops_events" ADD CONSTRAINT "liveops_events_remind_chk" CHECK (
  "remind_before_minutes" IS NULL OR "remind_before_minutes" BETWEEN 5 AND 20160
);
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_compacted_chk" CHECK ("compacted_count" >= 0);
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_text_chk" CHECK (length("text") > 0);
-- A draft that changes a task names it; other kinds never do.
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_target_chk" CHECK (
  ("kind" = 'TASK_UPDATE') = ("target_task_id" IS NOT NULL)
);
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_payload_chk" CHECK (
  ("kind" = 'TASK') OR ("payload" IS NOT NULL)
);

ALTER TABLE "liveops_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "liveops_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "liveops_events"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conversations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "conversations"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "conversation_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conversation_messages" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "conversation_messages"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "liveops_events", "conversations", "conversation_messages" TO luaflow_app;
  END IF;
END
$$;
