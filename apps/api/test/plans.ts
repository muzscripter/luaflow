import { randomUUID } from 'node:crypto';
import type { BillingPlan } from '@luaflow/db';
import { withTenant } from '@luaflow/db';
import type { TestApp } from './helpers.js';

/** Puts a studio on a paid plan for the rest of a test (active, current period). */
export async function setPlan(t: TestApp, orgId: string, plan: BillingPlan): Promise<void> {
  await withTenant(t.db, orgId, (tx) =>
    tx.billingAccount.upsert({
      where: { orgId },
      create: {
        orgId,
        plan,
        status: 'ACTIVE',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
      update: { plan, status: 'ACTIVE' },
    }),
  );
}

/** Gives a studio beta access, as redeeming a beta code does. */
export async function grantBeta(t: TestApp, orgId: string, userId: string): Promise<void> {
  const code = await t.db.betaCode.create({
    data: {
      id: randomUUID(),
      codeHash: randomUUID().replaceAll('-', ''),
      prefix: 'BETA-TST',
      label: 'e2e beta',
      credits: 0,
      maxUses: 1,
      createdById: userId,
    },
  });
  await withTenant(t.db, orgId, (tx) =>
    tx.betaRedemption.create({ data: { id: randomUUID(), codeId: code.id, orgId, userId } }),
  );
}
