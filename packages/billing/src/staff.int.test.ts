import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { CreditsService } from './credits.js';
import { StaffAccess } from './staff.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const run = uuidv7().slice(-8);
const staffEmail = `owner-${run}@staff.test`;
const credits = new CreditsService(db, {
  maxConcurrentJobs: 50,
  staff: new StaffAccess(db, [staffEmail.toUpperCase()]),
});

afterAll(async () => {
  await db.$disconnect();
});

async function user(email: string, verified: boolean) {
  return db.user.create({
    data: {
      id: uuidv7(),
      email,
      displayName: 'Person',
      emailVerifiedAt: verified ? new Date() : null,
    },
  });
}

async function studioOwnedBy(userId: string, role: 'OWNER' | 'DEVELOPER' = 'OWNER') {
  const orgId = uuidv7();
  await db.organization.create({ data: { id: orgId, slug: `s-${orgId.slice(-12)}`, name: 'S' } });
  await db.membership.create({ data: { id: uuidv7(), orgId, userId, role } });
  return orgId;
}

/** Runs more jobs than the free allowance covers; returns the first error code, if any. */
async function burn(orgId: string): Promise<string | undefined> {
  for (let i = 0; i < 20; i += 1) {
    const refId = `job-${i}`;
    try {
      await withTenant(db, orgId, (tx) =>
        credits.reserve(tx, orgId, { purpose: 'conversation', refId }),
      );
      await withTenant(db, orgId, (tx) =>
        credits.settle(tx, orgId, {
          purpose: 'conversation',
          refId,
          usage: {
            provider: 'anthropic',
            model: 'claude-opus-5-5',
            inputTokens: 200_000,
            outputTokens: 20_000,
          },
        }),
      );
    } catch (error) {
      return error instanceof AppError ? error.code : String(error);
    }
  }
  return undefined;
}

describe('StaffAccess', () => {
  it('gives a verified allow-listed owner’s studio unlimited AI, usage still recorded', async () => {
    const owner = await user(staffEmail, true);
    const orgId = await studioOwnedBy(owner.id);
    expect(await burn(orgId)).toBeUndefined();
    const events = await withTenant(db, orgId, (tx) =>
      tx.aiUsageEvent.findMany({ where: { orgId } }),
    );
    expect(events.length).toBe(20);
    expect(events.every((e) => e.credits === 0 && e.costMicros > 0n)).toBe(true);
  });

  it('keeps limits for everyone else, including unverified look-alikes and staff as members', async () => {
    const unverified = await user(`owner-${run}-x@staff.test`, false);
    expect(await burn(await studioOwnedBy(unverified.id))).toBe('plan_limit_reached');

    const regular = await user(`regular-${run}@example.test`, true);
    const staffMember = await user(`m-${run}@staff.test`, true);
    const orgId = await studioOwnedBy(regular.id);
    // A staff email that isn't on the list, added as a developer, changes nothing.
    await db.membership.create({
      data: { id: uuidv7(), orgId, userId: staffMember.id, role: 'DEVELOPER' },
    });
    expect(await burn(orgId)).toBe('plan_limit_reached');
  });

  it('does not count an allow-listed email that was never verified', async () => {
    const staff = new StaffAccess(db, [`late-${run}@staff.test`]);
    const person = await user(`late-${run}@staff.test`, false);
    expect(await staff.isStaffUser(person.id)).toBe(false);
  });
});
