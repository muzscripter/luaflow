-- CreateEnum
CREATE TYPE "AccessRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateTable
CREATE TABLE "access_requests" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "note" VARCHAR(500),
    "status" "AccessRequestStatus" NOT NULL DEFAULT 'PENDING',
    "invite_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "access_requests_status_created_at_idx" ON "access_requests"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "access_requests_email_idx" ON "access_requests"("email");



-- One open request per email, so the waitlist can't be flooded with repeats.
CREATE UNIQUE INDEX "access_requests_one_pending_per_email"
  ON "access_requests"("email") WHERE "status" = 'PENDING';
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_email_normalized_chk"
  CHECK ("email" = lower("email"));

-- Platform-level table (like access_invites): no tenant column, so no RLS.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "access_requests" TO luaflow_app;
  END IF;
END $$;
