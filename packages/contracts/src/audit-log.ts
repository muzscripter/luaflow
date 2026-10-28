import { z } from 'zod';
import { IdSchema } from './common.js';

export const AuditLogQuerySchema = z
  .object({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    action: z
      .string()
      .max(64)
      .regex(/^[a-z_.]+$/)
      .optional(),
  })
  .strict();
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogEntrySchema = z.object({
  id: IdSchema,
  action: z.string(),
  outcome: z.string(),
  actorType: z.enum(['USER', 'SYSTEM', 'AGENT']),
  actorUserId: z.string().nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  ipAddress: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

/** Logs: what shipLua did in the background and what went wrong, in plain words. */
export const SystemLogLevelSchema = z.enum(['error', 'warning', 'info', 'success']);
export type SystemLogLevel = z.infer<typeof SystemLogLevelSchema>;

export const SystemLogCategorySchema = z.enum(['connections', 'jobs', 'studio', 'account']);
export type SystemLogCategory = z.infer<typeof SystemLogCategorySchema>;

export const SystemLogQuerySchema = z
  .object({
    level: SystemLogLevelSchema.optional(),
    category: SystemLogCategorySchema.optional(),
    /** ISO time: only entries before it (for "Load older"). */
    before: z.iso.datetime().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type SystemLogQuery = z.infer<typeof SystemLogQuerySchema>;

export const SystemLogEntrySchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  level: SystemLogLevelSchema,
  category: SystemLogCategorySchema,
  /** Machine name, e.g. `connection.expired` or `insights.refresh`. */
  kind: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  /** What to do about it, when there is something to do. */
  fix: z.enum(['reconnect_roblox', 'open_integrations', 'open_studio']).nullable(),
  projectId: z.string().nullable(),
  attempts: z.number().int().nullable(),
});
export type SystemLogEntry = z.infer<typeof SystemLogEntrySchema>;
