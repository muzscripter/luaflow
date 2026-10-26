import { defineConfig } from 'prisma/config';

// Database URLs are read from the environment; they are never committed.
// Migrations run as the schema owner (MIGRATION_DATABASE_URL); the application connects as the
// restricted luaflow_app role (DATABASE_URL). Falling back to DATABASE_URL keeps single-role
// setups working. A placeholder lets `prisma generate` and `prisma validate` run offline.
const placeholder = 'postgresql://placeholder:placeholder@localhost:5432/placeholder';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? placeholder,
    ...(process.env.SHADOW_DATABASE_URL
      ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL }
      : {}),
  },
});
