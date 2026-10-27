-- CreateEnum
CREATE TYPE "WorkSessionStatus" AS ENUM ('ACTIVE', 'PAUSED', 'DONE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "work_sessions" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_id" UUID,
    "project_id" UUID,
    "release_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "goal" VARCHAR(2000),
    "target_update" VARCHAR(100),
    "status" "WorkSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" JSONB NOT NULL DEFAULT '[]',
    "remaining" JSONB NOT NULL DEFAULT '[]',
    "source" VARCHAR(100) NOT NULL,
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_log_settings" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "auto_tasks" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_log_settings_pkey" PRIMARY KEY ("org_id","user_id")
);

-- CreateIndex
CREATE INDEX "work_sessions_org_id_user_id_status_last_activity_at_idx" ON "work_sessions"("org_id", "user_id", "status", "last_activity_at");

-- CreateIndex
CREATE UNIQUE INDEX "work_sessions_org_id_id_key" ON "work_sessions"("org_id", "id");

-- AddForeignKey
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "agent_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_log_settings" ADD CONSTRAINT "work_log_settings_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_log_settings" ADD CONSTRAINT "work_log_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Hand-written: checks, tenant isolation and grants.
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_json_chk" CHECK (
  jsonb_typeof("notes") = 'array' AND jsonb_typeof("remaining") = 'array'
);

ALTER TABLE "work_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "work_sessions"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "work_log_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "work_log_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "work_log_settings"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "work_sessions" TO luaflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "work_log_settings" TO luaflow_app;
  END IF;
END
$$;
