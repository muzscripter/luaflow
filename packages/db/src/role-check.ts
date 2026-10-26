import type { DatabaseClient } from './client.js';

export interface DatabaseRoleInfo {
  role: string;
  superuser: boolean;
  bypassRls: boolean;
}

/** Reports whether the connected role could bypass row-level security. */
export async function inspectDatabaseRole(db: DatabaseClient): Promise<DatabaseRoleInfo> {
  const rows = await db.$queryRaw<{ role: string; superuser: boolean; bypass_rls: boolean }[]>`
    SELECT rolname AS role, rolsuper AS superuser, rolbypassrls AS bypass_rls
    FROM pg_roles WHERE rolname = current_user`;
  const row = rows[0];
  if (!row) {
    throw new Error('Could not inspect the current database role.');
  }
  return { role: row.role, superuser: row.superuser, bypassRls: row.bypass_rls };
}

/** Throws when the application is connected as a role that ignores row-level security. */
export async function assertRestrictedDatabaseRole(db: DatabaseClient): Promise<void> {
  const info = await inspectDatabaseRole(db);
  if (info.superuser || info.bypassRls) {
    throw new Error(
      `Database role "${info.role}" can bypass row-level security. Connect the application as the restricted luaflow_app role.`,
    );
  }
}
