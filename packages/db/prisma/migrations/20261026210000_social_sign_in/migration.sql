
-- CreateEnum
CREATE TYPE "IdentityProvider" AS ENUM ('ROBLOX', 'GOOGLE');

-- CreateTable
CREATE TABLE "external_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "IdentityProvider" NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "label" VARCHAR(320),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "external_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signup_tickets" (
    "id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "provider" "IdentityProvider" NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "label" VARCHAR(320),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signup_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "external_identities_user_id_idx" ON "external_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_identities_provider_subject_key" ON "external_identities"("provider", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "external_identities_user_id_provider_key" ON "external_identities"("user_id", "provider");

-- CreateIndex
CREATE INDEX "signup_tickets_expires_at_idx" ON "signup_tickets"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "signup_tickets_token_hash_key" ON "signup_tickets"("token_hash");

-- AddForeignKey
ALTER TABLE "external_identities" ADD CONSTRAINT "external_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: sanity limits and the application role's privileges.
ALTER TABLE "external_identities" ADD CONSTRAINT "external_identities_subject_not_blank" CHECK (length(btrim("subject")) > 0);
ALTER TABLE "signup_tickets" ADD CONSTRAINT "signup_tickets_subject_not_blank" CHECK (length(btrim("subject")) > 0);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "external_identities", "signup_tickets" TO luaflow_app;
  END IF;
END
$$;
