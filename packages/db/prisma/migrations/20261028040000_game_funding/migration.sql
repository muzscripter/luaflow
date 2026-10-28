-- CreateEnum
CREATE TYPE "FundingSpendCategory" AS ENUM ('UPDATE', 'ADS', 'CONTRACTOR', 'TOOLS', 'OTHER');

-- CreateTable
CREATE TABLE "funding_budgets" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "total_allocated" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'USD',
    "period_starts_on" DATE,
    "period_ends_on" DATE,
    "notes" VARCHAR(2000),
    "alert_threshold_pct" INTEGER NOT NULL DEFAULT 80,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "funding_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "funding_spend_entries" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'USD',
    "category" "FundingSpendCategory" NOT NULL,
    "spent_on" DATE NOT NULL,
    "notes" VARCHAR(2000),
    "release_id" UUID,
    "task_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "funding_spend_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "funding_budgets_org_id_project_id_created_at_idx" ON "funding_budgets"("org_id", "project_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "funding_budgets_org_id_id_key" ON "funding_budgets"("org_id", "id");

-- CreateIndex
CREATE INDEX "funding_spend_entries_org_id_budget_id_spent_on_idx" ON "funding_spend_entries"("org_id", "budget_id", "spent_on" DESC);

-- CreateIndex
CREATE INDEX "funding_spend_entries_org_id_project_id_spent_on_idx" ON "funding_spend_entries"("org_id", "project_id", "spent_on" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "funding_spend_entries_org_id_id_key" ON "funding_spend_entries"("org_id", "id");

-- AddForeignKey
ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_org_id_budget_id_fkey" FOREIGN KEY ("org_id", "budget_id") REFERENCES "funding_budgets"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_org_id_release_id_fkey" FOREIGN KEY ("org_id", "release_id") REFERENCES "releases"("org_id", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_org_id_task_id_fkey" FOREIGN KEY ("org_id", "task_id") REFERENCES "tasks"("org_id", "id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ───────────── hand-written ─────────────

ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_name_chk" CHECK (length(btrim("name")) > 0);
ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_amount_chk" CHECK ("total_allocated" >= 0);
ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_threshold_chk" CHECK ("alert_threshold_pct" >= 1 AND "alert_threshold_pct" <= 100);
ALTER TABLE "funding_budgets" ADD CONSTRAINT "funding_budgets_dates_chk" CHECK (
  "period_starts_on" IS NULL OR "period_ends_on" IS NULL OR "period_ends_on" >= "period_starts_on"
);

ALTER TABLE "funding_spend_entries" ADD CONSTRAINT "funding_spend_entries_amount_chk" CHECK ("amount" >= 0);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['funding_budgets', 'funding_spend_entries']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO luaflow_app', t);
    END IF;
  END LOOP;
END
$$;
