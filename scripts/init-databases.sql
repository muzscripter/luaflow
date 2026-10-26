-- Local and CI provisioning. Runs once as the database superuser before migrations.
--
-- Roles:
--   luaflow      owns the schema and runs migrations (MIGRATION_DATABASE_URL).
--   luaflow_app  is what the API and worker connect as (DATABASE_URL). It is not a superuser,
--                cannot bypass row-level security and gets table privileges from migrations.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'luaflow_app') THEN
    CREATE ROLE luaflow_app LOGIN PASSWORD 'luaflow_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Extra local databases: integration tests and Prisma's shadow database for drift checks.
CREATE DATABASE luaflow_test OWNER luaflow;
CREATE DATABASE luaflow_shadow OWNER luaflow;
