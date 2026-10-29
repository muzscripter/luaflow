import { AppError } from '@luaflow/contracts';
import { Prisma, type TransactionClient, type BillingPlan } from '@luaflow/db';
import { z } from 'zod';
import { effectivePlan } from './credits.js';

const cap = z.number().int().min(0).max(1_000_000);
const entry = z
  .object({
    name: z.string().trim().min(1).max(40),
    model: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,63}$/),
    modelName: z.string().trim().min(1).max(60),
    messagesPerMonth: cap,
    funnelGroupsPerGame: cap,
    experimentsPerGame: cap,
    winnerAnalysis: z.boolean(),
    historyDays: cap.refine((v) => v > 0),
  })
  .strict();
export type PlanPolicy = z.infer<typeof entry>;
export const PlanPolicyOverridesSchema = z
  .object({
    FREE: entry.partial().optional(),
    CREATOR: entry.partial().optional(),
    STUDIO: entry.partial().optional(),
    STUDIO_PRO: entry.partial().optional(),
  })
  .strict();
export type PlanPolicyOverrides = z.infer<typeof PlanPolicyOverridesSchema>;

const defaults: Record<BillingPlan, PlanPolicy> = {
  FREE: {
    name: 'Free',
    model: 'claude-haiku-5-5',
    modelName: 'shipLua Quick',
    messagesPerMonth: 30,
    funnelGroupsPerGame: 1,
    experimentsPerGame: 1,
    winnerAnalysis: false,
    historyDays: 14,
  },
  CREATOR: {
    name: 'Pro',
    model: 'claude-sonnet-5-5',
    modelName: 'shipLua Core',
    messagesPerMonth: 1000,
    funnelGroupsPerGame: 5,
    experimentsPerGame: 20,
    winnerAnalysis: true,
    historyDays: 90,
  },
  STUDIO: {
    name: 'Pro Plus',
    model: 'claude-sonnet-5-5',
    modelName: 'shipLua Core',
    messagesPerMonth: 3000,
    funnelGroupsPerGame: 20,
    experimentsPerGame: 100,
    winnerAnalysis: true,
    historyDays: 180,
  },
  STUDIO_PRO: {
    name: 'Enterprise',
    model: 'claude-opus-5-5',
    modelName: 'shipLua Deep',
    messagesPerMonth: 8000,
    funnelGroupsPerGame: 100,
    experimentsPerGame: 500,
    winnerAnalysis: true,
    historyDays: 365,
  },
};

/** Server configuration, never accepted from a client. Invalid configuration fails closed. */
export function planPolicy(plan: BillingPlan, overrides?: PlanPolicyOverrides): PlanPolicy {
  const config =
    overrides ?? PlanPolicyOverridesSchema.parse(JSON.parse(process.env.PLAN_POLICY_V1 || '{}'));
  return { ...defaults[plan], ...config[plan] };
}

export async function policyFor(tx: TransactionClient, orgId: string, now = new Date()) {
  const account = await tx.billingAccount.findUnique({ where: { orgId } });
  const comp = await tx.compPlan.findUnique({ where: { orgId } });
  const plan = account ? effectivePlan({ ...account, comp }, now) : 'FREE';
  return { id: plan, ...planPolicy(plan) };
}

export function assertRoom(used: number, limit: number, feature: string): void {
  if (used >= limit)
    throw new AppError(
      'plan_limit_reached',
      `Upgrade to use ${feature}. Your plan includes ${limit}.`,
    );
}

/** Serialize count + create on the existing project row; private and Studio funnels both count. */
export async function assertProjectRoom(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
  kind: 'funnel' | 'experiment',
) {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects WHERE org_id = ${orgId}::uuid AND id = ${projectId}::uuid FOR UPDATE`,
  );
  const policy = await policyFor(tx, orgId);
  const used =
    kind === 'funnel'
      ? await tx.savedAnalysis.count({
          where: { orgId, projectId, kind: 'FUNNEL', archivedAt: null },
        })
      : await tx.experiment.count({ where: { orgId, projectId, status: { not: 'ARCHIVED' } } });
  assertRoom(
    used,
    kind === 'funnel' ? policy.funnelGroupsPerGame : policy.experimentsPerGame,
    kind === 'funnel' ? 'more funnel groups' : 'more experiments',
  );
}

export function assertHistory(from: string, days: number, now = new Date()): void {
  const earliest = new Date(now);
  earliest.setUTCHours(0, 0, 0, 0);
  // Date queries use completed UTC days, ending yesterday by default. Today may be partial.
  earliest.setUTCDate(earliest.getUTCDate() - days);
  if (new Date(from) < earliest)
    throw new AppError('plan_limit_reached', `Upgrade to use more than ${days} days of history.`);
}

export async function automationEnabled(
  tx: TransactionClient,
  orgId: string,
  kind: 'brain' | 'monitoring',
) {
  const flag = await tx.featureFlag.findUnique({ where: { key: `org:${orgId}:${kind}` } });
  return flag?.enabled !== false;
}

/** Public branded model labels share the same operator configuration as plan defaults. */
export function brandedModelName(id: string): string {
  for (const plan of ['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
    const policy = planPolicy(plan);
    if (policy.model === id) return policy.modelName;
  }
  return id;
}
