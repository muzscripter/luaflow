import { hash, verify } from '@node-rs/argon2';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

// OWASP Password Storage Cheat Sheet baseline for Argon2id: m=19 MiB, t=2, p=1.
// `Algorithm` is an ambient const enum that cannot be used under isolatedModules; 2 = Argon2id.
const ARGON2ID = 2;
const ARGON2_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

// Verified against when the user does not exist, so unknown-email and wrong-password
// paths cost the same time. Computed lazily once.
let dummyHashPromise: Promise<string> | undefined;
function dummyHash(): Promise<string> {
  dummyHashPromise ??= hash('luaflow-dummy-password-for-timing', ARGON2_OPTIONS);
  return dummyHashPromise;
}

/**
 * Thrown when every Argon2 slot is busy and the short queue is full (or the wait ran out), so a
 * flood of sign-ins fails fast instead of piling 19 MiB hashes onto the CPU. The API maps it to 429.
 */
export class PasswordHashBusyError extends Error {
  constructor() {
    super('password hashing is busy');
    this.name = 'PasswordHashBusyError';
  }
}

export interface PasswordHashLimits {
  /** Hashes or verifications running at once. */
  maxConcurrent: number;
  /** Callers allowed to wait for a slot; more than this are refused at once. */
  maxQueued: number;
  /** How long a queued caller waits before it is refused. */
  maxWaitMs: number;
}

let limits: PasswordHashLimits = { maxConcurrent: 4, maxQueued: 16, maxWaitMs: 5_000 };
let active = 0;
const waiting: { grant: () => void }[] = [];

export function configurePasswordHashing(next: PasswordHashLimits): void {
  limits = { ...next };
}

/** For tests and metrics: slots in use and callers waiting. */
export function passwordHashLoad(): { active: number; queued: number } {
  return { active, queued: waiting.length };
}

async function acquire(): Promise<void> {
  if (active < limits.maxConcurrent) {
    active += 1;
    return;
  }
  if (waiting.length >= limits.maxQueued) throw new PasswordHashBusyError();
  await new Promise<void>((resolve, reject) => {
    const entry = {
      grant: () => {
        clearTimeout(timer);
        resolve();
      },
    };
    const timer = setTimeout(() => {
      const index = waiting.indexOf(entry);
      if (index >= 0) waiting.splice(index, 1);
      reject(new PasswordHashBusyError());
    }, limits.maxWaitMs);
    waiting.push(entry);
  });
}

function release(): void {
  const next = waiting.shift();
  if (next) {
    // The slot passes straight to the next caller; `active` stays the same.
    next.grant();
    return;
  }
  active -= 1;
}

async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  await acquire();
  try {
    return await work();
  } finally {
    release();
  }
}

export async function hashPassword(password: string): Promise<string> {
  return withSlot(() => hash(password, ARGON2_OPTIONS));
}

export async function verifyPassword(phcHash: string, password: string): Promise<boolean> {
  return withSlot(async () => {
    try {
      return await verify(phcHash, password);
    } catch {
      // Malformed hash: treat as a failed verification, never as success.
      return false;
    }
  });
}

/** Verifies against `phcHash`, or against a dummy hash when there is none. */
export async function verifyPasswordOrDummy(
  phcHash: string | null | undefined,
  password: string,
): Promise<boolean> {
  if (!phcHash) {
    await verifyPassword(await dummyHash(), password);
    return false;
  }
  return verifyPassword(phcHash, password);
}

export type PasswordStrengthResult = { ok: true } | { ok: false; reason: string };

/**
 * NIST SP 800-63B style: length over composition rules. A breached-password check
 * (k-anonymity range API) is planned with the mailer in Phase 2.
 */
export function validatePasswordStrength(
  password: string,
  context: { email?: string; displayName?: string } = {},
): PasswordStrengthResult {
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) {
    return { ok: false, reason: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (length > PASSWORD_MAX_LENGTH) {
    return { ok: false, reason: `Password must be at most ${PASSWORD_MAX_LENGTH} characters.` };
  }
  const lowered = password.toLowerCase();
  const emailLocal = context.email?.split('@')[0]?.toLowerCase();
  if (emailLocal && emailLocal.length >= 4 && lowered.includes(emailLocal)) {
    return { ok: false, reason: 'Password must not contain your email address.' };
  }
  if (new Set(password).size < 4) {
    return { ok: false, reason: 'Password is too repetitive.' };
  }
  return { ok: true };
}
