-- CreateTable
CREATE TABLE "game_access_limits" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_access_limits_pkey" PRIMARY KEY ("org_id","user_id")
);

-- CreateTable
CREATE TABLE "project_members" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "added_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_members_pkey" PRIMARY KEY ("org_id","project_id","user_id")
);

-- CreateIndex
CREATE INDEX "project_members_org_id_user_id_idx" ON "project_members"("org_id", "user_id");

-- AddForeignKey
ALTER TABLE "game_access_limits" ADD CONSTRAINT "game_access_limits_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_access_limits" ADD CONSTRAINT "game_access_limits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation and grants.
ALTER TABLE "game_access_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_access_limits" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "game_access_limits"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "project_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "project_members" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "project_members"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "game_access_limits" TO luaflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "project_members" TO luaflow_app;
  END IF;
END
$$;
