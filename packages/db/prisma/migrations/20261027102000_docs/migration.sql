-- CreateEnum
CREATE TYPE "DocKind" AS ENUM ('DESIGN', 'CASE_STUDY', 'POSTMORTEM', 'NOTES');

-- CreateTable
CREATE TABLE "docs" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID,
    "kind" "DocKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "docs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "docs_org_id_archived_at_updated_at_idx" ON "docs"("org_id", "archived_at", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "docs_org_id_id_key" ON "docs"("org_id", "id");

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "docs" ADD CONSTRAINT "docs_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Hand-written: keep documents to a size a prompt can quote.
ALTER TABLE "docs" ADD CONSTRAINT "docs_body_len_chk" CHECK (char_length("body") <= 100000);

ALTER TABLE "docs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "docs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "docs"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "docs" TO luaflow_app;
  END IF;
END
$$;
