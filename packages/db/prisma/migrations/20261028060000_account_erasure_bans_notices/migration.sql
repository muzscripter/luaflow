-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "device_hash" VARCHAR(64);

-- CreateEnum
CREATE TYPE "AccessBanKind" AS ENUM ('ACCOUNT', 'IP', 'FINGERPRINT');

-- CreateEnum
CREATE TYPE "UserNoticeKind" AS ENUM ('GIFT', 'ADMIN');

-- CreateTable
CREATE TABLE "access_bans" (
    "id" UUID NOT NULL,
    "kind" "AccessBanKind" NOT NULL,
    "user_id" UUID,
    "subject_hash" VARCHAR(64),
    "reason" VARCHAR(200) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lifted_at" TIMESTAMPTZ(3),

    CONSTRAINT "access_bans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_notices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "UserNoticeKind" NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "preview" VARCHAR(240) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "path" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "access_bans_kind_subject_hash_idx" ON "access_bans"("kind", "subject_hash");

-- CreateIndex
CREATE INDEX "access_bans_user_id_kind_idx" ON "access_bans"("user_id", "kind");

-- CreateIndex
CREATE INDEX "user_notices_user_id_created_at_idx" ON "user_notices"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "access_bans" ADD CONSTRAINT "access_bans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notices" ADD CONSTRAINT "user_notices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── hand-written ─────────────
-- Account bans name a person and store no hash. IP and browser bans store only a hash, so the
-- raw address or cookie is not kept. These tables are looked up before a studio is known
-- (like sessions), so they are not tenant-scoped.
ALTER TABLE "access_bans" ADD CONSTRAINT "access_bans_subject_chk" CHECK (
  ("kind" = 'ACCOUNT' AND "user_id" IS NOT NULL AND "subject_hash" IS NULL)
  OR ("kind" IN ('IP', 'FINGERPRINT') AND "subject_hash" IS NOT NULL)
);

ALTER TABLE "user_notices" ADD CONSTRAINT "user_notices_path_chk" CHECK (
  "path" IS NULL OR "path" ~ '^/app/[\w./?=&-]+$'
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "access_bans", "user_notices" TO luaflow_app;
  END IF;
END
$$;
