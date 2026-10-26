-- CreateEnum
CREATE TYPE "ReleaseStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'RELEASED', 'CANCELED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'CANCELED');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- AlterEnum
ALTER TYPE "OrgRole" ADD VALUE 'PROJECT_MANAGER';

-- CreateTable
CREATE TABLE "releases" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(5000),
    "status" "ReleaseStatus" NOT NULL DEFAULT 'PLANNED',
    "target_date" DATE,
    "released_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "project_id" UUID,
    "release_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(10000),
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "priority" "TaskPriority" NOT NULL DEFAULT 'NONE',
    "assignee_id" UUID,
    "due_date" DATE,
    "labels" VARCHAR(32)[] DEFAULT ARRAY[]::VARCHAR(32)[],
    "rank" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "finding_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_by_type" "ActorType" NOT NULL DEFAULT 'USER',
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_comments" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" VARCHAR(5000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_dependencies" (
    "org_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "blocked_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_dependencies_pkey" PRIMARY KEY ("task_id","blocked_by_id")
);

-- CreateTable
CREATE TABLE "task_events" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_user_id" UUID,
    "kind" VARCHAR(32) NOT NULL,
    "data" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "releases_org_id_status_target_date_idx" ON "releases"("org_id", "status", "target_date");

-- CreateIndex
CREATE UNIQUE INDEX "releases_org_id_id_key" ON "releases"("org_id", "id");

-- CreateIndex
CREATE INDEX "tasks_org_id_status_rank_idx" ON "tasks"("org_id", "status", "rank");

-- CreateIndex
CREATE INDEX "tasks_org_id_assignee_id_status_idx" ON "tasks"("org_id", "assignee_id", "status");

-- CreateIndex
CREATE INDEX "tasks_org_id_release_id_idx" ON "tasks"("org_id", "release_id");

-- CreateIndex
CREATE INDEX "tasks_org_id_due_date_idx" ON "tasks"("org_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_org_id_id_key" ON "tasks"("org_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_org_id_number_key" ON "tasks"("org_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_org_id_finding_id_key" ON "tasks"("org_id", "finding_id");

-- CreateIndex
CREATE INDEX "task_comments_org_id_task_id_created_at_idx" ON "task_comments"("org_id", "task_id", "created_at");

-- CreateIndex
CREATE INDEX "task_dependencies_org_id_blocked_by_id_idx" ON "task_dependencies"("org_id", "blocked_by_id");

-- CreateIndex
CREATE INDEX "task_events_org_id_created_at_idx" ON "task_events"("org_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "task_events_org_id_task_id_created_at_idx" ON "task_events"("org_id", "task_id", "created_at");

-- AddForeignKey
ALTER TABLE "releases" ADD CONSTRAINT "releases_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "releases" ADD CONSTRAINT "releases_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_release_id_fkey" FOREIGN KEY ("org_id", "release_id") REFERENCES "releases"("org_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_org_id_task_id_fkey" FOREIGN KEY ("org_id", "task_id") REFERENCES "tasks"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_org_id_task_id_fkey" FOREIGN KEY ("org_id", "task_id") REFERENCES "tasks"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_org_id_blocked_by_id_fkey" FOREIGN KEY ("org_id", "blocked_by_id") REFERENCES "tasks"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_org_id_task_id_fkey" FOREIGN KEY ("org_id", "task_id") REFERENCES "tasks"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── hand-written ─────────────
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_not_self" CHECK ("task_id" <> "blocked_by_id");
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_number_positive" CHECK ("number" > 0);
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_labels_limit" CHECK (cardinality("labels") <= 8);

ALTER TABLE "releases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "releases" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "releases"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tasks" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tasks"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "task_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_comments" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "task_comments"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "task_dependencies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_dependencies" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "task_dependencies"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

ALTER TABLE "task_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "task_events"
  USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "releases", "tasks", "task_comments", "task_dependencies" TO luaflow_app;
    -- Task history is append-only for the application.
    REVOKE UPDATE, DELETE ON "task_events" FROM luaflow_app;
    GRANT SELECT, INSERT ON "task_events" TO luaflow_app;
  END IF;
END
$$;
