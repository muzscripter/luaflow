import { z } from 'zod';
import { defineJobs } from './definitions.js';

/** Every job type the platform runs. The API enqueues these; apps/worker handles them. */
export const JOBS = defineJobs({
  /** Re-checks what a Roblox connection can read for each linked experience. */
  'connections.discover': {
    queue: 'connections',
    maxAttempts: 4,
    payload: z.object({ connectionId: z.uuid() }).strict(),
  },
  /** Writes one assistant answer from stored data with the configured model. */
  'assistant.run': {
    queue: 'assistant',
    maxAttempts: 4,
    payload: z.object({ runId: z.uuid() }).strict(),
  },
  /** Reads an experience's Roblox analytics and runs the health checks. */
  'health.refresh': {
    queue: 'connections',
    maxAttempts: 4,
    payload: z.object({ reportId: z.uuid() }).strict(),
  },
  /** Reads an experience's daily Roblox metrics and experimental benchmarks into the cache. */
  'insights.refresh': {
    queue: 'connections',
    maxAttempts: 4,
    payload: z.object({ projectId: z.uuid() }).strict(),
  },
  /** Scores an experience's latest daily analytics for anomalies (robust z-score). */
  'analytics.anomalies': {
    queue: 'maintenance',
    maxAttempts: 3,
    payload: z.object({ projectId: z.uuid() }).strict(),
  },
  /** Writes one studio's insight cards for Home for one UTC day (one capped AI call at most). */
  'insights.daily': {
    queue: 'maintenance',
    maxAttempts: 3,
    payload: z.object({ day: z.iso.date() }).strict(),
  },
  /** Runs one agent run: the step loop with gated tools, on the configured model. */
  'agent.run': {
    queue: 'assistant',
    maxAttempts: 3,
    payload: z.object({ runId: z.uuid() }).strict(),
  },
  /** Reviews the scripts sealed for one audit run with the configured model. */
  'review.run': {
    queue: 'assistant',
    maxAttempts: 4,
    payload: z.object({ reviewId: z.uuid() }).strict(),
  },
  /** Proposes fixes for one measured problem from the scripts sealed by the Studio plugin. */
  'fix.run': {
    queue: 'assistant',
    maxAttempts: 4,
    payload: z.object({ fixId: z.uuid() }).strict(),
  },
});

export type Jobs = typeof JOBS;
