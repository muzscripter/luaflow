-- CreateEnum
CREATE TYPE "PlaybookAnswerValue" AS ENUM ('YES', 'NO', 'NOT_A_FIT');

-- CreateTable
CREATE TABLE "playbook_answers" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "item_id" VARCHAR(40) NOT NULL,
    "answer" "PlaybookAnswerValue" NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "playbook_answers_pkey" PRIMARY KEY ("org_id","project_id","item_id")
);

-- AddForeignKey
ALTER TABLE "playbook_answers" ADD CONSTRAINT "playbook_answers_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "playbook_answers" ADD CONSTRAINT "playbook_answers_item_id_chk"
  CHECK ("item_id" ~ '^[a-z0-9-]{1,40}$');

ALTER TABLE "playbook_answers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "playbook_answers" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "playbook_answers"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "playbook_answers" TO luaflow_app;
  END IF;
END
$$;
