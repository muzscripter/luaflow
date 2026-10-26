import { Prisma } from './generated/prisma/client.js';

function targetIncludes(error: Prisma.PrismaClientKnownRequestError, field: string): boolean {
  const meta = error.meta as Record<string, unknown> | undefined;
  const target = meta?.['target'];
  if (Array.isArray(target)) {
    return target.some((item) => String(item).includes(field));
  }
  if (typeof target === 'string') {
    return target.includes(field);
  }
  // Driver adapters may report the constraint under a different key; fall back to the message.
  return error.message.includes(field);
}

/** True for a unique constraint violation (optionally on a column or constraint name). */
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  return field === undefined || targetIncludes(error, field);
}

export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}
