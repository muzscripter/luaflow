// Production database provisioning. Runs before migrations on every API deploy.
//
// Connects as the schema owner (MIGRATION_DATABASE_URL) and makes sure the restricted application
// role named in DATABASE_URL exists with that password and cannot bypass row-level security.
// Migrations grant table privileges only to a role that already exists, so this must run first.
// Never prints passwords or connection strings.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../packages/db/package.json', import.meta.url));
const { Client } = require('pg');

const ownerUrl = process.env.MIGRATION_DATABASE_URL;
const appUrl = process.env.DATABASE_URL;
if (!ownerUrl || !appUrl) {
  console.error('db-provision: MIGRATION_DATABASE_URL and DATABASE_URL are both required.');
  process.exit(1);
}

const app = new URL(appUrl);
const role = decodeURIComponent(app.username);
const password = decodeURIComponent(app.password);
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) {
  console.error('db-provision: the DATABASE_URL user must be a plain lowercase role name.');
  process.exit(1);
}
if (role === decodeURIComponent(new URL(ownerUrl).username)) {
  console.error(
    'db-provision: DATABASE_URL must use a different role from MIGRATION_DATABASE_URL.',
  );
  process.exit(1);
}
if (password.length < 24) {
  console.error('db-provision: the application role password must be at least 24 characters.');
  process.exit(1);
}

const client = new Client({ connectionString: ownerUrl });
await client.connect();
try {
  const { rows } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
  const verb = rows.length === 0 ? 'CREATE' : 'ALTER';
  // format() quotes the identifier and the password literal on the server side.
  const { rows: sql } = await client.query(
    `SELECT format('${verb} ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE', $1::text, $2::text) AS stmt`,
    [role, password],
  );
  await client.query(sql[0].stmt);
  const { rows: grant } = await client.query(
    `SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), $1::text) AS stmt`,
    [role],
  );
  await client.query(grant[0].stmt);
  const { rows: usage } = await client.query(
    `SELECT format('GRANT USAGE ON SCHEMA public TO %I', $1::text) AS stmt`,
    [role],
  );
  await client.query(usage[0].stmt);
  console.log(`db-provision: application role ${verb === 'CREATE' ? 'created' : 'verified'}.`);
} finally {
  await client.end();
}
