import { z } from 'zod';
import { IdSchema } from './common.js';

/**
 * Game health from Roblox's Analytics Query API: crashes, out-of-memory exits, server memory by
 * server age and frame rate, with deterministic checks that turn them into alerts.
 */

export const HealthAlertSchema = z.object({
  /** Which check raised it, e.g. "crash-rate-new-version". */
  check: z.string(),
  severity: z.enum(['high', 'medium', 'low']),
  title: z.string(),
  detail: z.string(),
  /** What to look at next, in plain words. */
  advice: z.string(),
});
export type HealthAlertDto = z.infer<typeof HealthAlertSchema>;

export const HealthChartSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(['line', 'bar']),
  /** Unit as Roblox reports it, when known. */
  unit: z.string().nullable(),
  points: z.array(z.object({ label: z.string(), value: z.number() })),
  /** Index of a point to mark, e.g. where a new version started. */
  markIndex: z.number().int().nullable(),
  note: z.string().nullable(),
});
export type HealthChartDto = z.infer<typeof HealthChartSchema>;

export const HealthReportDtoSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  isMock: z.boolean(),
  alerts: z.array(HealthAlertSchema),
  charts: z.array(HealthChartSchema),
  /** Metrics that could not be read, said plainly. */
  gaps: z.array(z.string()),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export type HealthReportDto = z.infer<typeof HealthReportDtoSchema>;

export const HealthAvailabilitySchema = z.object({
  state: z.enum(['ready', 'needs_universe', 'needs_connection', 'needs_scope']),
  detail: z.string(),
});
export type HealthAvailabilityDto = z.infer<typeof HealthAvailabilitySchema>;

export const HealthOverviewSchema = z.object({
  availability: HealthAvailabilitySchema,
  report: HealthReportDtoSchema.nullable(),
});
export type HealthOverviewDto = z.infer<typeof HealthOverviewSchema>;
