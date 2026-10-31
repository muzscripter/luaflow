import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client.js';
import { withTenant } from './tenant.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });

afterAll(async () => {
  await db.$disconnect();
});

async function org() {
  return db.organization.create({
    data: { id: randomUUID(), slug: `rls-${randomUUID().slice(0, 8)}`, name: 'RLS' },
  });
}

// Org-scoped tables that are deliberately outside RLS: they are read before a tenant is known
// (membership resolution, invitation, invite-link and admin access-invite acceptance at signup, OAuth callbacks, Studio plugin and MCP
// bearer tokens, and the plugin's sign-in codes), are served by the org service alongside memberships
// (studio icons), are looked up by Stripe webhooks or beta codes before the studio is known
// (billing accounts, Stripe events, beta redemptions), or hold system-wide events (audit log). Each query on them filters by org_id in code.
const RLS_EXEMPT = new Set([
  'access_invites',
  'agent_tokens',
  'analytics_ingest_keys',
  'market_chart_observations',
  'market_samples',
  'market_universes',
  'audit_logs',
  'beta_redemptions',
  'billing_accounts',
  'invitations',
  'invite_links',
  'memberships',
  'oauth_flows',
  'org_icons',
  'studio_pairings',
  'cli_pairings',
  'stripe_events',
  'studio_tokens',
]);

describe('row-level security on tenant tables', () => {
  it('is forced on every table with an org_id column, except the documented exemptions', async () => {
    const rows = await db.$queryRaw<{ table: string; enabled: boolean; forced: boolean }[]>`
      SELECT c.relname AS "table", c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'org_id' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace`;
    const unprotected = rows
      .filter((row) => !RLS_EXEMPT.has(row.table) && !(row.enabled && row.forced))
      .map((row) => row.table);
    expect(unprotected).toEqual([]);
    expect(rows.map((row) => row.table)).toContain('job_runs');
  });

  it('blocks reads and writes without app.org_id', async () => {
    const a = await org();
    await expect(
      db.project.create({
        data: { id: randomUUID(), orgId: a.id, name: 'No tenant', createdById: randomUUID() },
      }),
    ).rejects.toThrow(/row-level security/);
    await withTenant(db, a.id, (tx) =>
      tx.project.create({
        data: { id: randomUUID(), orgId: a.id, name: 'Scoped', createdById: randomUUID() },
      }),
    );
    expect(await db.project.count({ where: { orgId: a.id } })).toBe(0);
  });

  it('only shows the current tenant’s rows and rejects writes for another tenant', async () => {
    const a = await org();
    const b = await org();
    const projectB = await withTenant(db, b.id, (tx) =>
      tx.project.create({
        data: { id: randomUUID(), orgId: b.id, name: 'B', createdById: randomUUID() },
      }),
    );
    const seenFromA = await withTenant(db, a.id, (tx) =>
      tx.project.findUnique({ where: { id: projectB.id } }),
    );
    expect(seenFromA).toBeNull();
    await expect(
      withTenant(db, a.id, (tx) =>
        tx.project.create({
          data: { id: randomUUID(), orgId: b.id, name: 'Smuggled', createdById: randomUUID() },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
    const updated = await withTenant(db, a.id, (tx) =>
      tx.project.updateMany({ where: { id: projectB.id }, data: { name: 'hijacked' } }),
    );
    expect(updated.count).toBe(0);
  });

  it('does not leak the tenant setting to later transactions on the same connection', async () => {
    const a = await org();
    await withTenant(db, a.id, (tx) =>
      tx.project.create({
        data: { id: randomUUID(), orgId: a.id, name: 'A', createdById: randomUUID() },
      }),
    );
    const rows = await db.$queryRaw<{ setting: string | null }[]>`
      SELECT current_setting('app.org_id', true) AS setting`;
    expect(rows[0]?.setting ?? '').toBe('');
  });

  it('rejects non-UUID tenant ids before touching the database', async () => {
    await expect(
      withTenant(db, "x'; DROP TABLE projects; --", () => Promise.resolve(1)),
    ).rejects.toThrow(/UUID/);
  });
});
