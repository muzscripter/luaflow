-- CreateTable
CREATE TABLE "sign_in_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "fingerprint" BYTEA NOT NULL,
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "alerted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sign_in_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sign_in_devices_user_id_alerted_at_idx" ON "sign_in_devices"("user_id", "alerted_at");

-- CreateIndex
CREATE UNIQUE INDEX "sign_in_devices_user_id_fingerprint_key" ON "sign_in_devices"("user_id", "fingerprint");

-- AddForeignKey
ALTER TABLE "sign_in_devices" ADD CONSTRAINT "sign_in_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── hand-written ─────────────
-- User-scoped like sessions and mfa_challenges (no org_id), so outside tenant RLS. The app role
-- gets its grants from the schema's default privileges. Additive only: no table is rewritten.
-- A fingerprint is always one SHA-256 digest; anything else is a bug, not data.
ALTER TABLE "sign_in_devices"
  ADD CONSTRAINT "sign_in_devices_fingerprint_len" CHECK (octet_length("fingerprint") = 32);
