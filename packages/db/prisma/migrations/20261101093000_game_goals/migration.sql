-- CreateTable
CREATE TABLE "game_goals" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "deadline" DATE NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "game_goals_org_id_project_id_deadline_idx" ON "game_goals"("org_id", "project_id", "deadline");

-- AddForeignKey
ALTER TABLE "game_goals" ADD CONSTRAINT "game_goals_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation and grants.
ALTER TABLE "game_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_goals" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "game_goals"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "game_goals" TO luaflow_app;
  END IF;
END
$$;
