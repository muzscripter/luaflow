-- CreateEnum
CREATE TYPE "ConnectionMethod" AS ENUM ('ROBLOX_OAUTH', 'ROBLOX_API_KEY');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('ACTIVE', 'DEGRADED', 'EXPIRED', 'REVOKED', 'ERROR');

-- CreateEnum
CREATE TYPE "SecretKind" AS ENUM ('ROBLOX_REFRESH_TOKEN', 'ROBLOX_ACCESS_TOKEN', 'ROBLOX_API_KEY');

-- CreateEnum
CREATE TYPE "Capability" AS ENUM ('UNIVERSE_READ', 'DEVELOPER_PRODUCT_READ', 'GAME_PASS_READ', 'ANALYTICS_READ', 'INSTANCE_READ');

-- CreateEnum
CREATE TYPE "CapabilityState" AS ENUM ('AVAILABLE', 'MISSING_SCOPE', 'UNSUPPORTED', 'ERROR', 'UNKNOWN');

-- CreateTable
CREATE TABLE "connections" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "method" "ConnectionMethod" NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "label" VARCHAR(100) NOT NULL,
    "is_mock" BOOLEAN NOT NULL DEFAULT false,
    "roblox_owner_user_id" BIGINT,
    "roblox_owner_name" VARCHAR(100),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_verified_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(500),
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "connection_scopes" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "scope" VARCHAR(96) NOT NULL,
    "roblox_universe_id" BIGINT,

    CONSTRAINT "connection_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_connections" (
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_connections_pkey" PRIMARY KEY ("project_id","connection_id")
);

-- CreateTable
CREATE TABLE "encrypted_secrets" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "kind" "SecretKind" NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "auth_tag" BYTEA NOT NULL,
    "encrypted_data_key" BYTEA NOT NULL,
    "kms_key_id" VARCHAR(256) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),
    "destroyed_at" TIMESTAMPTZ(3),

    CONSTRAINT "encrypted_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_flows" (
    "id" UUID NOT NULL,
    "state_hash" BYTEA NOT NULL,
    "nonce_hash" BYTEA NOT NULL,
    "code_verifier" BYTEA NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID,
    "redirect_after" VARCHAR(256) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_flows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capability_statuses" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "capability" "Capability" NOT NULL,
    "state" "CapabilityState" NOT NULL,
    "detail" VARCHAR(500),
    "checked_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "capability_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "connections_org_id_status_idx" ON "connections"("org_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "connections_org_id_id_key" ON "connections"("org_id", "id");

-- CreateIndex
CREATE INDEX "connection_scopes_org_id_idx" ON "connection_scopes"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "connection_scopes_connection_id_scope_roblox_universe_id_key" ON "connection_scopes"("connection_id", "scope", "roblox_universe_id");

-- CreateIndex
CREATE INDEX "project_connections_org_id_connection_id_idx" ON "project_connections"("org_id", "connection_id");

-- CreateIndex
CREATE INDEX "encrypted_secrets_connection_id_kind_destroyed_at_idx" ON "encrypted_secrets"("connection_id", "kind", "destroyed_at");

-- CreateIndex
CREATE INDEX "encrypted_secrets_org_id_idx" ON "encrypted_secrets"("org_id");

-- CreateIndex
CREATE INDEX "oauth_flows_expires_at_idx" ON "oauth_flows"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_flows_state_hash_key" ON "oauth_flows"("state_hash");

-- CreateIndex
CREATE INDEX "capability_statuses_org_id_idx" ON "capability_statuses"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "capability_statuses_project_id_connection_id_capability_key" ON "capability_statuses"("project_id", "connection_id", "capability");

-- AddForeignKey
ALTER TABLE "connections" ADD CONSTRAINT "connections_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "connection_scopes" ADD CONSTRAINT "connection_scopes_org_id_connection_id_fkey" FOREIGN KEY ("org_id", "connection_id") REFERENCES "connections"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_connections" ADD CONSTRAINT "project_connections_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_connections" ADD CONSTRAINT "project_connections_org_id_connection_id_fkey" FOREIGN KEY ("org_id", "connection_id") REFERENCES "connections"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encrypted_secrets" ADD CONSTRAINT "encrypted_secrets_org_id_connection_id_fkey" FOREIGN KEY ("org_id", "connection_id") REFERENCES "connections"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_statuses" ADD CONSTRAINT "capability_statuses_org_id_project_id_fkey" FOREIGN KEY ("org_id", "project_id") REFERENCES "projects"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_statuses" ADD CONSTRAINT "capability_statuses_org_id_connection_id_fkey" FOREIGN KEY ("org_id", "connection_id") REFERENCES "connections"("org_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: tenant isolation for connection data. oauth_flows is exempt on purpose: the
-- callback finds the flow by its state hash before the workspace is known, and every flow is
-- bound to the user and session that started it.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'connections', 'connection_scopes', 'project_connections', 'encrypted_secrets',
    'capability_statuses'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org_id()) WITH CHECK (org_id = app_current_org_id())',
      t
    );
  END LOOP;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "connections", "connection_scopes", "project_connections", "encrypted_secrets",
      "capability_statuses", "oauth_flows"
    TO luaflow_app;
  END IF;
END
$$;
