import { z } from 'zod';
import { IdSchema } from './common.js';

const Money = z.number().nonnegative().max(100_000_000).multipleOf(0.01);
const Day = z.iso.date();
const Currency = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');

export const FundingSpendCategorySchema = z.enum([
  'UPDATE',
  'ADS',
  'CONTRACTOR',
  'TOOLS',
  'OTHER',
]);
export type FundingSpendCategory = z.infer<typeof FundingSpendCategorySchema>;

export const FUNDING_SPEND_CATEGORY_LABELS: Record<FundingSpendCategory, string> = {
  UPDATE: 'Update',
  ADS: 'Ads',
  CONTRACTOR: 'Contractor',
  TOOLS: 'Tools',
  OTHER: 'Other',
};

export const CreateFundingBudgetRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Give it a name').max(100),
    totalAllocated: Money,
    currency: Currency.optional(),
    periodStartsOn: Day.nullable().optional(),
    periodEndsOn: Day.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    alertThresholdPct: z.number().int().min(1).max(100).optional(),
  })
  .strict()
  .refine(
    (v) => !v.periodStartsOn || !v.periodEndsOn || v.periodStartsOn <= v.periodEndsOn,
    { message: 'The end date is before the start date', path: ['periodEndsOn'] },
  );
export type CreateFundingBudgetRequest = z.infer<typeof CreateFundingBudgetRequestSchema>;

export const UpdateFundingBudgetRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Give it a name').max(100).optional(),
    totalAllocated: Money.optional(),
    currency: Currency.optional(),
    periodStartsOn: Day.nullable().optional(),
    periodEndsOn: Day.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    alertThresholdPct: z.number().int().min(1).max(100).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' })
  .refine(
    (v) => !v.periodStartsOn || !v.periodEndsOn || v.periodStartsOn <= v.periodEndsOn,
    { message: 'The end date is before the start date', path: ['periodEndsOn'] },
  );
export type UpdateFundingBudgetRequest = z.infer<typeof UpdateFundingBudgetRequestSchema>;

export const CreateFundingSpendRequestSchema = z
  .object({
    budgetId: IdSchema,
    amount: Money,
    currency: Currency.optional(),
    category: FundingSpendCategorySchema,
    spentOn: Day,
    notes: z.string().trim().max(2000).nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    taskId: IdSchema.nullable().optional(),
  })
  .strict();
export type CreateFundingSpendRequest = z.infer<typeof CreateFundingSpendRequestSchema>;

export const UpdateFundingSpendRequestSchema = z
  .object({
    amount: Money.optional(),
    currency: Currency.optional(),
    category: FundingSpendCategorySchema.optional(),
    spentOn: Day.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    releaseId: IdSchema.nullable().optional(),
    taskId: IdSchema.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });
export type UpdateFundingSpendRequest = z.infer<typeof UpdateFundingSpendRequestSchema>;

export const FundingBudgetParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, budgetId: IdSchema })
  .strict();

export const FundingSpendParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, entryId: IdSchema })
  .strict();

export const FundingAlertLevelSchema = z.enum(['ok', 'warning', 'over']);
export type FundingAlertLevel = z.infer<typeof FundingAlertLevelSchema>;

export const FundingAlertSchema = z.object({
  level: FundingAlertLevelSchema,
  /** Spend as a percent of allocated, or null when allocated is zero. */
  spendPct: z.number().nullable(),
  message: z.string(),
});
export type FundingAlertDto = z.infer<typeof FundingAlertSchema>;

export const FundingSpendEntrySchema = z.object({
  id: IdSchema,
  budgetId: IdSchema,
  amount: z.number(),
  currency: z.string(),
  category: FundingSpendCategorySchema,
  spentOn: z.string(),
  notes: z.string().nullable(),
  release: z.object({ id: IdSchema, name: z.string() }).nullable(),
  task: z.object({ id: IdSchema, number: z.number().int(), title: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type FundingSpendEntryDto = z.infer<typeof FundingSpendEntrySchema>;

export const FundingBudgetSchema = z.object({
  id: IdSchema,
  project: z.object({ id: IdSchema, name: z.string() }),
  name: z.string(),
  totalAllocated: z.number(),
  currency: z.string(),
  periodStartsOn: z.string().nullable(),
  periodEndsOn: z.string().nullable(),
  notes: z.string().nullable(),
  alertThresholdPct: z.number().int(),
  /** Sum of spend entries on this budget, same currency. */
  totalSpend: z.number(),
  remaining: z.number(),
  alert: FundingAlertSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type FundingBudgetDto = z.infer<typeof FundingBudgetSchema>;

/**
 * Revenue context for comparing funding to what the game has made.
 * Always Robux from owned-experience analytics — never converted to USD, never fabricated.
 */
export const FundingRevenueSchema = z.object({
  source: z.literal('roblox_analytics_daily_revenue'),
  label: z.string(),
  unit: z.literal('robux'),
  disclaimer: z.string(),
  /** Sum of stored DailyRevenue observations, or null when none. */
  lifetimeRobux: z.number().nullable(),
  /** Sum over the most recent `recentDays` calendar days with data, or null when none. */
  recentRobux: z.number().nullable(),
  recentDays: z.number().int(),
  /** How many daily observation rows contribute to lifetime. */
  dayCount: z.number().int(),
  /** True when any contributing observation came from the demo adapter. */
  isMock: z.boolean(),
  available: z.boolean(),
});
export type FundingRevenueDto = z.infer<typeof FundingRevenueSchema>;

export const FundingOverviewSchema = z.object({
  project: z.object({ id: IdSchema, name: z.string() }),
  budgets: z.array(FundingBudgetSchema),
  spend: z.array(FundingSpendEntrySchema),
  /** Sum of totalAllocated across budgets that share the primary currency, else null. */
  totals: z.object({
    currency: z.string().nullable(),
    allocated: z.number(),
    spend: z.number(),
    remaining: z.number(),
    /** Worst alert across budgets (over > warning > ok). */
    alert: FundingAlertSchema,
  }),
  revenue: FundingRevenueSchema,
});
export type FundingOverviewDto = z.infer<typeof FundingOverviewSchema>;
