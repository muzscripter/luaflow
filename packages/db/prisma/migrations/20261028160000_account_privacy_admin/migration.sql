-- CreateEnum
CREATE TYPE "InboxMessageKind" AS ENUM ('GIFT', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccessBanKind" AS ENUM ('ACCOUNT', 'IP', 'DEVICE', 'EMAIL');

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "device_key" BYTEA;

-- CreateTable
CREATE TABLE "inbox_messages" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "InboxMessageKind" NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "from_name" VARCHAR(80) NOT NULL,
    "path" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inbox_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_bans" (
    "id" UUID NOT NULL,
    "kind" "AccessBanKind" NOT NULL,
    "subject" VARCHAR(128) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "lifted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_bans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbox_messages_user_id_created_at_idx" ON "inbox_messages"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "access_bans_kind_subject_lifted_at_idx" ON "access_bans"("kind", "subject", "lifted_at");

-- AddForeignKey
ALTER TABLE "inbox_messages" ADD CONSTRAINT "inbox_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: account erasure has to revoke Roblox grants the person created, including in a
-- studio they have since left. Row-level security would otherwise hide those rows from the app
-- role. The setting is one user id (and optionally one Roblox user id), not a global bypass.
-- Queries still filter by that same id; this policy only lets those rows through.
CREATE OR REPLACE FUNCTION app_erasure_match(created_by uuid, roblox_owner bigint)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT created_by::text = coalesce(current_setting('app.erasure_user_id', true), '')
    OR (
      roblox_owner IS NOT NULL
      AND coalesce(current_setting('app.erasure_roblox_id', true), '') <> ''
      AND roblox_owner::text = current_setting('app.erasure_roblox_id', true)
    );
$$;

CREATE POLICY connection_erasure ON "connections"
  USING (app_erasure_match(created_by_id, roblox_owner_user_id))
  WITH CHECK (app_erasure_match(created_by_id, roblox_owner_user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT EXECUTE ON FUNCTION app_erasure_match(uuid, bigint) TO luaflow_app;
  END IF;
END
$$;
