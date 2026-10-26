-- CreateEnum
CREATE TYPE "AgentTokenScope" AS ENUM ('READ', 'DRAFT');

-- CreateEnum
CREATE TYPE "TaskDraftStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DISMISSED');

-- CreateTable
CREATE TABLE "agent_tokens" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "scope" "AgentTokenScope" NOT NULL DEFAULT 'READ',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "agent_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_drafts" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(10000),
    "priority" "TaskPriority" NOT NULL DEFAULT 'NONE',
    "project_id" UUID,
    "release_id" UUID,
    "finding_id" UUID,
    "source" VARCHAR(100) NOT NULL,
    "status" "TaskDraftStatus" NOT NULL DEFAULT 'PENDING',
    "proposed_by_id" UUID NOT NULL,
    "token_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "task_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_tokens_org_id_user_id_revoked_at_idx" ON "agent_tokens"("org_id", "user_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tokens_token_hash_key" ON "agent_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "task_drafts_org_id_status_created_at_idx" ON "task_drafts"("org_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "task_drafts_org_id_id_key" ON "task_drafts"("org_id", "id");

-- AddForeignKey
ALTER TABLE "agent_tokens" ADD CONSTRAINT "agent_tokens_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_tokens" ADD CONSTRAINT "agent_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "agent_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_decided_chk" CHECK (
  ("status" = 'PENDING' AND "decided_at" IS NULL AND "decided_by_id" IS NULL)
  OR ("status" <> 'PENDING' AND "decided_at" IS NOT NULL AND "decided_by_id" IS NOT NULL)
);
ALTER TABLE "task_drafts" ADD CONSTRAINT "task_drafts_task_chk" CHECK (("status" = 'ACCEPTED') = ("task_id" IS NOT NULL));

ALTER TABLE "task_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_drafts" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "task_drafts"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    -- agent_tokens is read by hash before a tenant is known, like studio_tokens: no RLS.
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_tokens", "task_drafts" TO luaflow_app;
  END IF;
END
$$;
