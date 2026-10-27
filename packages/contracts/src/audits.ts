import { z } from 'zod';
import { IdSchema } from './common.js';
import { SeveritySchema } from './projects.js';

export const UPLOAD_FORMATS = ['rbxlx', 'rbxmx', 'luau-bundle'] as const;
export const UploadFormatSchema = z.enum(UPLOAD_FORMATS);
export type UploadFormat = z.infer<typeof UploadFormatSchema>;

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const AuditUploadQuerySchema = z
  .object({
    format: UploadFormatSchema,
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^[^/\\\0<>]+$/, 'Invalid file name'),
    /** "1" also asks the AI to review the riskiest scripts after the check. */
    aiReview: z.enum(['0', '1']).optional(),
  })
  .strict();
export type AuditUploadQuery = z.infer<typeof AuditUploadQuerySchema>;

/** Body of a `luau-bundle` upload: a folder of sources read by the browser. */
export const LuauBundleSchema = z
  .object({
    files: z
      .array(
        z
          .object({
            path: z.string().min(1).max(512),
            content: z.string().max(2 * 1024 * 1024),
          })
          .strict(),
      )
      .min(1)
      .max(5000),
  })
  .strict();
export type LuauBundle = z.infer<typeof LuauBundleSchema>;

export const FindingStatusSchema = z.enum([
  'OPEN',
  'ACKNOWLEDGED',
  'RESOLVED',
  'FALSE_POSITIVE',
  'ACCEPTED_RISK',
]);
export type FindingStatusDto = z.infer<typeof FindingStatusSchema>;

/** Statuses a person can set. RESOLVED is set by the next audit that no longer sees the issue. */
export const UserSettableFindingStatusSchema = z.enum([
  'OPEN',
  'ACKNOWLEDGED',
  'FALSE_POSITIVE',
  'ACCEPTED_RISK',
]);

export const RecommendationSchema = z.object({
  summary: z.string(),
  steps: z.array(z.string()),
  example: z.string().optional(),
});

export const FindingDtoSchema = z.object({
  id: IdSchema,
  ruleId: z.string(),
  ruleVersion: z.number().int(),
  category: z.string(),
  severity: SeveritySchema,
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  title: z.string(),
  description: z.string(),
  impact: z.string(),
  recommendation: RecommendationSchema,
  scriptPath: z.string().nullable(),
  line: z.number().int().nullable(),
  status: FindingStatusSchema,
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
  evidence: z
    .object({
      subject: z.string(),
      lineStart: z.number().int().nullable(),
      excerpt: z.string().nullable(),
    })
    .nullable(),
});
export type FindingDto = z.infer<typeof FindingDtoSchema>;

export const InventorySchema = z.object({
  instanceCount: z.number().int(),
  scripts: z.object({
    total: z.number().int(),
    server: z.number().int(),
    client: z.number().int(),
    modules: z.number().int(),
    disabled: z.number().int(),
    linesOfCode: z.number().int(),
  }),
  monetization: z.object({
    developerProductIds: z.array(z.string()),
    gamePassIds: z.array(z.string()),
    receiptHandlers: z.array(z.object({ scriptPath: z.string(), line: z.number().int() })),
    promptsProductPurchase: z.boolean(),
  }),
  remotes: z.array(z.object({ name: z.string(), className: z.string(), path: z.string() })),
  externalHosts: z.array(z.string()),
  /** What the code shows about playbook questions; missing on audits from before it existed. */
  playbook: z.array(z.object({ itemId: z.string(), evidence: z.string() })).optional(),
});
export type InventoryDto = z.infer<typeof InventorySchema>;

export const AuditRunDtoSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']),
  trigger: z.enum(['MANUAL', 'SCHEDULED']),
  ruleSetVersion: z.string(),
  findingsTotal: z.number().int(),
  findingsOpened: z.number().int(),
  findingsResolved: z.number().int(),
  durationMs: z.number().int().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  source: z
    .object({
      kind: z.enum(['RBXLX_UPLOAD', 'RBXMX_UPLOAD', 'ROJO_UPLOAD', 'STUDIO_PLUGIN']),
      fileName: z.string(),
      sha256: z.string(),
      sizeBytes: z.number().int(),
      scriptCount: z.number().int(),
    })
    .nullable(),
  requestedBy: z.object({ id: IdSchema, displayName: z.string() }).nullable(),
});
export type AuditRunDto = z.infer<typeof AuditRunDtoSchema>;

export const AuditReportDtoSchema = z.object({
  run: AuditRunDtoSchema,
  summary: z
    .object({
      bySeverity: z.record(z.string(), z.number().int()),
      byCategory: z.record(z.string(), z.number().int()),
      total: z.number().int(),
      highestSeverity: z.string().nullable(),
    })
    .nullable(),
  inventory: InventorySchema.nullable(),
  warnings: z.array(z.string()),
  ruleErrors: z.array(z.object({ ruleId: z.string(), message: z.string() })),
  rules: z.array(
    z.object({ id: z.string(), title: z.string(), category: z.string(), description: z.string() }),
  ),
  findings: z.array(FindingDtoSchema),
});
export type AuditReportDto = z.infer<typeof AuditReportDtoSchema>;

export const AuditRunParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, auditRunId: IdSchema })
  .strict();

export const FindingParamsSchema = z.object({ orgId: IdSchema, findingId: IdSchema }).strict();

export const FindingListQuerySchema = z
  .object({
    status: z.union([FindingStatusSchema, z.literal('active')]).default('active'),
    severity: SeveritySchema.optional(),
    category: z.string().max(32).optional(),
  })
  .strict();
export type FindingListQuery = z.infer<typeof FindingListQuerySchema>;

export const FindingTransitionRequestSchema = z
  .object({
    toStatus: UserSettableFindingStatusSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type FindingTransitionRequest = z.infer<typeof FindingTransitionRequestSchema>;

/** Public, stateless single-script check used by the website demo. Nothing is stored. */
export const ScriptCheckRequestSchema = z
  .object({
    source: z.string().max(64 * 1024),
    scriptClass: z.enum(['Script', 'LocalScript', 'ModuleScript']).default('Script'),
  })
  .strict();
export type ScriptCheckRequest = z.infer<typeof ScriptCheckRequestSchema>;

export const ScriptCheckFindingSchema = z.object({
  ruleId: z.string(),
  severity: SeveritySchema,
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  category: z.string(),
  title: z.string(),
  description: z.string(),
  impact: z.string(),
  line: z.number().int().nullable(),
  recommendation: RecommendationSchema,
});
export type ScriptCheckFinding = z.infer<typeof ScriptCheckFindingSchema>;

export const ScriptCheckResponseSchema = z.object({
  engineVersion: z.string(),
  durationMs: z.number(),
  findings: z.array(ScriptCheckFindingSchema),
});
export type ScriptCheckResponse = z.infer<typeof ScriptCheckResponseSchema>;

/** Findings per finished audit and what is open now, for the Analytics page. */
export const GuardianTrendSchema = z.object({
  /** Finished audits, oldest first, at most 30. */
  runs: z.array(
    z.object({
      id: IdSchema,
      createdAt: z.iso.datetime(),
      total: z.number().int(),
      bySeverity: z.record(SeveritySchema, z.number().int()),
      scriptCount: z.number().int().nullable(),
    }),
  ),
  openByCategory: z.array(z.object({ category: z.string(), count: z.number().int() })),
  openBySeverity: z.record(SeveritySchema, z.number().int()),
});
export type GuardianTrendDto = z.infer<typeof GuardianTrendSchema>;
