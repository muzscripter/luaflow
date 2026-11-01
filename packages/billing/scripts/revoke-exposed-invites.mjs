// Revokes access invites whose code went out in a /signup?invite= link (see exposed-invites.ts).
// Dry run unless --apply is given. Prints counts only, never codes or code prefixes.
//
//   DATABASE_URL=<owner url> pnpm --filter @luaflow/billing revoke-exposed-invites [--before=ISO] [--apply]
//
// Run it once the fragment links (/signup#invite=…, PR #106) are live. --before defaults to now,
// which is right when run straight after that deploy; later, pass the deploy time instead.
import { AuditLogService } from '@luaflow/audit-log';
import { createPrismaClient } from '@luaflow/db';
import { revokeExposedAccessInvites } from '../dist/index.js';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const beforeArg = args.find((arg) => arg.startsWith('--before='))?.slice('--before='.length);
// An empty --before= (e.g. an unset shell variable) is an error, never "now": with --apply it
// would also revoke invites made after the fragment links went live.
const createdBefore = beforeArg === undefined ? new Date() : new Date(beforeArg.trim() || NaN);
if (Number.isNaN(createdBefore.getTime())) {
  console.error('--before must be an ISO date, e.g. --before=2026-10-30T00:00:00Z');
  process.exit(1);
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const db = createPrismaClient({ databaseUrl });
try {
  const result = await revokeExposedAccessInvites(db, new AuditLogService(db), {
    createdBefore,
    dryRun: !apply,
  });
  console.log(
    apply
      ? `Revoked ${result.revoked} of ${result.matched} usable invites created before ${createdBefore.toISOString()}.`
      : `Dry run: ${result.matched} usable invites created before ${createdBefore.toISOString()} would be revoked. Re-run with --apply.`,
  );
} finally {
  await db.$disconnect();
}
