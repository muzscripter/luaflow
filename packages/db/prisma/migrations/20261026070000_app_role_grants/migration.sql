-- Hand-written: privileges for the restricted application role.
--
-- The API and worker connect as `luaflow_app` (provisioned outside migrations, see
-- scripts/init-databases.sql). It must not be a superuser or have BYPASSRLS, otherwise the
-- row-level security policies added for tenant tables would not apply to it.
-- If the role does not exist (single-role development setups), the grants are skipped.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO luaflow_app', current_schema());
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO luaflow_app', current_schema());
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO luaflow_app', current_schema());
    -- Defense in depth for the append-only audit log (the trigger also rejects these).
    REVOKE UPDATE, DELETE ON "audit_logs" FROM luaflow_app;
    -- Prisma's migration bookkeeping is not the application's business. The table is absent
    -- when migrations are replayed into a shadow database.
    IF to_regclass('_prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON "_prisma_migrations" FROM luaflow_app;
    END IF;
  ELSE
    RAISE NOTICE 'role luaflow_app not found; skipping application grants';
  END IF;
END
$$;
