-- CreateEnum
CREATE TYPE "PlanAssignMode" AS ENUM ('SUGGEST', 'NONE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocKind" ADD VALUE 'PLAN';
ALTER TYPE "DocKind" ADD VALUE 'SPEC';
ALTER TYPE "DocKind" ADD VALUE 'REPORT';

-- AlterTable
ALTER TABLE "conversation_messages" ADD COLUMN     "doc_ids" UUID[] DEFAULT ARRAY[]::UUID[];

-- AlterTable
ALTER TABLE "docs" ADD COLUMN     "agent_run_id" UUID,
ADD COLUMN     "conversation_id" UUID,
ADD COLUMN     "event_id" UUID,
ADD COLUMN     "release_id" UUID;

-- AlterTable
ALTER TABLE "member_preferences" ADD COLUMN     "plan_assign" "PlanAssignMode" NOT NULL DEFAULT 'SUGGEST',
ADD COLUMN     "plan_auto_accept" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "plan_docs" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "task_drafts" ADD COLUMN     "created_doc_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "conversation_id" UUID,
ADD COLUMN     "doc_id" UUID;

-- CreateIndex
CREATE INDEX "docs_org_id_release_id_idx" ON "docs"("org_id", "release_id");

-- CreateIndex
CREATE INDEX "docs_org_id_event_id_idx" ON "docs"("org_id", "event_id");

-- CreateIndex
CREATE INDEX "docs_agent_run_id_idx" ON "docs"("agent_run_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_doc_id_fkey" FOREIGN KEY ("org_id", "doc_id") REFERENCES "docs"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_conversation_id_fkey" FOREIGN KEY ("org_id", "conversation_id") REFERENCES "conversations"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_org_id_release_id_fkey" FOREIGN KEY ("org_id", "release_id") REFERENCES "releases"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_org_id_event_id_fkey" FOREIGN KEY ("org_id", "event_id") REFERENCES "liveops_events"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_org_id_conversation_id_fkey" FOREIGN KEY ("org_id", "conversation_id") REFERENCES "conversations"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_agent_run_id_fkey" FOREIGN KEY ("agent_run_id") REFERENCES "agent_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
