-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "archived_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "playbook_suggestions" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "item_id" VARCHAR(40) NOT NULL,
    "answer" "PlaybookAnswerValue" NOT NULL,
    "evidence" VARCHAR(300) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "agent_run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "playbook_suggestions_pkey" PRIMARY KEY ("org_id","project_id","item_id")
);

-- AddForeignKey
ALTER TABLE "playbook_suggestions" ADD CONSTRAINT "playbook_suggestions_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation and grants.
ALTER TABLE "playbook_suggestions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "playbook_suggestions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "playbook_suggestions"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "playbook_suggestions" TO luaflow_app;
  END IF;
END
$$;
