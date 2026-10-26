export { createPrismaClient, type DatabaseClient } from './client.js';
export { isUniqueViolation, isForeignKeyViolation } from './errors.js';
export type { TenantContext, TransactionClient } from './tenant.js';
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
} from './generated/prisma/client.js';
export { OrgRole, ActorType, UserStatus, UserTokenPurpose } from './generated/prisma/enums.js';
export {
  assertRestrictedDatabaseRole,
  inspectDatabaseRole,
  type DatabaseRoleInfo,
} from './role-check.js';
