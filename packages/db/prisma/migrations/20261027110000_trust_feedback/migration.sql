-- CreateEnum
CREATE TYPE "ReportKind" AS ENUM ('BUG', 'FEEDBACK', 'IDEA');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('NEW', 'TRIAGED', 'PLANNED', 'FIXED', 'WONT_FIX', 'DUPLICATE');

-- CreateEnum
CREATE TYPE "KnownIssueStatus" AS ENUM ('INVESTIGATING', 'IDENTIFIED', 'FIXING', 'MONITORING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "KnownIssueArea" AS ENUM ('DASHBOARD', 'AI', 'STUDIO_PLUGIN', 'ROBLOX_CONNECTION', 'INSIGHTS', 'GUARDIAN', 'BILLING', 'SIGN_IN', 'WEBSITE', 'OTHER');

-- CreateEnum
CREATE TYPE "AnnouncementLevel" AS ENUM ('NEW', 'INFO', 'MAINTENANCE', 'INCIDENT');

-- CreateEnum
CREATE TYPE "AnnouncementAudience" AS ENUM ('PUBLIC', 'SIGNED_IN');

-- CreateTable
CREATE TABLE "product_reports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "studio_id" UUID,
    "kind" "ReportKind" NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "details" TEXT NOT NULL,
    "page" VARCHAR(300),
    "browser" VARCHAR(80),
    "allow_contact" BOOLEAN NOT NULL DEFAULT false,
    "status" "ReportStatus" NOT NULL DEFAULT 'NEW',
    "reply" VARCHAR(2000),
    "team_note" VARCHAR(2000),
    "known_issue_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "known_issues" (
    "id" UUID NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "summary" VARCHAR(2000) NOT NULL,
    "workaround" VARCHAR(1000),
    "status" "KnownIssueStatus" NOT NULL DEFAULT 'INVESTIGATING',
    "area" "KnownIssueArea" NOT NULL DEFAULT 'OTHER',
    "published" BOOLEAN NOT NULL DEFAULT true,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "known_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "known_issue_affected" (
    "issue_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "known_issue_affected_pkey" PRIMARY KEY ("issue_id","user_id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "level" "AnnouncementLevel" NOT NULL DEFAULT 'INFO',
    "audience" "AnnouncementAudience" NOT NULL DEFAULT 'SIGNED_IN',
    "link_url" VARCHAR(500),
    "link_label" VARCHAR(40),
    "starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_reports_user_id_created_at_idx" ON "product_reports"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "product_reports_status_created_at_idx" ON "product_reports"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "product_reports_known_issue_id_idx" ON "product_reports"("known_issue_id");

-- CreateIndex
CREATE INDEX "known_issues_published_status_updated_at_idx" ON "known_issues"("published", "status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "known_issue_affected_user_id_idx" ON "known_issue_affected"("user_id");

-- CreateIndex
CREATE INDEX "announcements_starts_at_ends_at_idx" ON "announcements"("starts_at", "ends_at");

-- AddForeignKey
ALTER TABLE "product_reports" ADD CONSTRAINT "product_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_reports" ADD CONSTRAINT "product_reports_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_reports" ADD CONSTRAINT "product_reports_known_issue_id_fkey" FOREIGN KEY ("known_issue_id") REFERENCES "known_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "known_issue_affected" ADD CONSTRAINT "known_issue_affected_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "known_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "known_issue_affected" ADD CONSTRAINT "known_issue_affected_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a resolved issue always records when, and an announcement ends after it starts.
ALTER TABLE "known_issues" ADD CONSTRAINT "known_issues_resolved_at_check"
  CHECK ((status = 'RESOLVED') = (resolved_at IS NOT NULL));
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_window_check"
  CHECK (ends_at IS NULL OR ends_at > starts_at);
