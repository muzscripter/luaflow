-- "Was this helpful?" answers on insights, one per member and insight.
-- CreateTable
CREATE TABLE "insight_feedback" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "insight_key" VARCHAR(200) NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "helpful" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "insight_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "insight_feedback_metric_helpful_idx" ON "insight_feedback"("metric", "helpful");

-- CreateIndex
CREATE UNIQUE INDEX "insight_feedback_org_id_insight_key_user_id_key" ON "insight_feedback"("org_id", "insight_key", "user_id");

-- AddForeignKey
ALTER TABLE "insight_feedback" ADD CONSTRAINT "insight_feedback_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insight_feedback" ADD CONSTRAINT "insight_feedback_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insight_feedback" ADD CONSTRAINT "insight_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: tenant isolation like every other org-scoped table.
ALTER TABLE "insight_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insight_feedback" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "insight_feedback"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "insight_feedback" TO luaflow_app;
  END IF;
END
$$;
