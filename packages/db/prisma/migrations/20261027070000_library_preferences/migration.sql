-- CreateTable
CREATE TABLE "member_project_states" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "last_opened_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_project_states_pkey" PRIMARY KEY ("org_id","user_id","project_id")
);

-- CreateTable
CREATE TABLE "member_preferences" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "default_model" VARCHAR(64),
    "notify_approvals" BOOLEAN NOT NULL DEFAULT true,
    "notify_agent_results" BOOLEAN NOT NULL DEFAULT true,
    "notify_game_alerts" BOOLEAN NOT NULL DEFAULT true,
    "notify_weekly_digest" BOOLEAN NOT NULL DEFAULT false,
    "notify_product_news" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_preferences_pkey" PRIMARY KEY ("org_id","user_id")
);

-- CreateIndex
CREATE INDEX "member_project_states_org_id_user_id_last_opened_at_idx" ON "member_project_states"("org_id", "user_id", "last_opened_at" DESC);

-- AddForeignKey
ALTER TABLE "member_project_states" ADD CONSTRAINT "member_project_states_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_project_states" ADD CONSTRAINT "member_project_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_project_states" ADD CONSTRAINT "member_project_states_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_preferences" ADD CONSTRAINT "member_preferences_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_preferences" ADD CONSTRAINT "member_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a default model is an id, never free text.
ALTER TABLE "member_preferences" ADD CONSTRAINT "member_preferences_default_model_chk" CHECK (
  "default_model" IS NULL OR "default_model" ~ '^[a-z0-9][a-z0-9.-]*$'
);

ALTER TABLE "member_project_states" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_project_states" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "member_project_states"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "member_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "member_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "member_preferences"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "member_project_states", "member_preferences" TO luaflow_app;
  END IF;
END
$$;
