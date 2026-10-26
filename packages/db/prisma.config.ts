import { defineConfig } from 'prisma/config';

// Database URLs are read from the environment; they are never committed.
// A placeholder lets `prisma generate` and `prisma validate` run without a database.
const placeholder = 'postgresql://placeholder:placeholder@localhost:5432/placeholder';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env.DATABASE_URL ?? placeholder,
    ...(process.env.SHADOW_DATABASE_URL
      ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL }
      : {}),
  },
});
