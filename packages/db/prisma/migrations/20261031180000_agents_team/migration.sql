-- CreateEnum
CREATE TYPE "AgentKind" AS ENUM ('SPECIALIST', 'COORDINATOR');

-- AlterTable
ALTER TABLE "agents" ADD COLUMN     "is_primary" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kind" "AgentKind" NOT NULL DEFAULT 'SPECIALIST',
ADD COLUMN     "role" VARCHAR(200);

-- AlterTable
ALTER TABLE "conversation_messages" ADD COLUMN     "hops" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "sender_agent_id" UUID,
ADD COLUMN     "sender_name" VARCHAR(100);

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "agent_id" UUID;

-- CreateTable
CREATE TABLE "agent_stops" (
    "org_id" UUID NOT NULL,
    "stopped_by_id" UUID NOT NULL,
    "stopped_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_stops_pkey" PRIMARY KEY ("org_id")
);

-- CreateIndex
CREATE INDEX "conversations_org_id_agent_id_user_id_idx" ON "conversations"("org_id", "agent_id", "user_id");

-- AddForeignKey
ALTER TABLE "agent_stops" ADD CONSTRAINT "agent_stops_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_org_id_agent_id_fkey" FOREIGN KEY ("org_id", "agent_id") REFERENCES "agents"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation like every other org-scoped table.
ALTER TABLE "agent_stops" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_stops" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "agent_stops"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_stops" TO luaflow_app;
  END IF;
END
$$;
