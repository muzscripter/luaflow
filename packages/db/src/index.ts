export { createPrismaClient, type DatabaseClient } from './client.js';
export { isUniqueViolation, isForeignKeyViolation } from './errors.js';
export { withTenant, type TenantContext, type TransactionClient } from './tenant.js';
export { Prisma } from './generated/prisma/client.js';
export type {
  User,
  Session,
  Organization,
  Membership,
  Invitation,
  AuditLog,
  PasswordCredential,
  UserToken,
  TotpFactor,
  MfaRecoveryCode,
  MfaChallenge,
  Project,
  SourceSnapshot,
  AuditRun,
  Finding,
  FindingEvidence,
  FindingStatusChange,
} from './generated/prisma/client.js';
export {
  OrgRole,
  ActorType,
  UserStatus,
  UserTokenPurpose,
  ProjectStatus,
  SourceKind,
  AuditTrigger,
  JobStatus,
  FindingSeverity,
  Confidence,
  FindingStatus,
  EvidenceKind,
} from './generated/prisma/enums.js';
export {
  assertRestrictedDatabaseRole,
  inspectDatabaseRole,
  type DatabaseRoleInfo,
} from './role-check.js';
