-- CreateTable
CREATE TABLE "home_insight_days" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "model" VARCHAR(64),
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_insight_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_insight_cards" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "day_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "key" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "rank" INTEGER NOT NULL,
    "metric" VARCHAR(64),
    "title" VARCHAR(120) NOT NULL,
    "why" VARCHAR(300) NOT NULL,
    "next_step" VARCHAR(200) NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "facts" JSONB NOT NULL,
    "evidence_path" VARCHAR(300) NOT NULL,
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "dismissed_at" TIMESTAMPTZ(3),
    "dismissed_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_insight_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_insight_days_org_id_id_key" ON "home_insight_days"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "home_insight_days_org_id_day_key" ON "home_insight_days"("org_id", "day");

-- CreateIndex
CREATE INDEX "home_insight_cards_org_id_day_rank_idx" ON "home_insight_cards"("org_id", "day", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "home_insight_cards_org_id_day_key_key" ON "home_insight_cards"("org_id", "day", "key");

-- AddForeignKey
ALTER TABLE "home_insight_days" ADD CONSTRAINT "home_insight_days_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_insight_cards" ADD CONSTRAINT "home_insight_cards_org_id_day_id_fkey" FOREIGN KEY ("org_id", "day_id") REFERENCES "home_insight_days"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_insight_cards" ADD CONSTRAINT "home_insight_cards_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: allowed values, tenant isolation and grants.
ALTER TABLE "home_insight_days" ADD CONSTRAINT "home_insight_days_source_chk"
  CHECK ("source" IN ('ai', 'template'));
ALTER TABLE "home_insight_cards" ADD CONSTRAINT "home_insight_cards_source_chk"
  CHECK ("source" IN ('ai', 'template'));
ALTER TABLE "home_insight_cards" ADD CONSTRAINT "home_insight_cards_facts_chk"
  CHECK (jsonb_typeof("facts") = 'object');
ALTER TABLE "home_insight_cards" ADD CONSTRAINT "home_insight_cards_evidence_chk"
  CHECK (left("evidence_path", 1) = '/');

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['home_insight_days', 'home_insight_cards'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())',
      t
    );
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "home_insight_days", "home_insight_cards" TO luaflow_app;
  END IF;
END
$$;
