import { afterEach, describe, expect, it } from 'vitest';
import {
  configurePasswordHashing,
  hashPassword,
  passwordHashLoad,
  PasswordHashBusyError,
  validatePasswordStrength,
  verifyPassword,
  verifyPasswordOrDummy,
} from './password.js';

describe('password hashing', () => {
  it('uses argon2id and verifies', async () => {
    const hash = await hashPassword('correct horse battery staple');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456,t=2,p=1');
    await expect(verifyPassword(hash, 'correct horse battery staple')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'wrong horse battery staple')).resolves.toBe(false);
  });

  it('treats malformed hashes as failures', async () => {
    await expect(verifyPassword('not-a-hash', 'anything')).resolves.toBe(false);
  });

  it('returns false for a missing hash after doing equivalent work', async () => {
    await expect(verifyPasswordOrDummy(null, 'anything at all')).resolves.toBe(false);
  });
});

describe('validatePasswordStrength', () => {
  it('enforces length bounds', () => {
    expect(validatePasswordStrength('short').ok).toBe(false);
    expect(validatePasswordStrength('a'.repeat(129)).ok).toBe(false);
    expect(validatePasswordStrength('a reasonable passphrase').ok).toBe(true);
  });

  it('rejects passwords containing the email local part', () => {
    expect(
      validatePasswordStrength('muzdeveloper2026!', { email: 'muzdeveloper@example.com' }).ok,
    ).toBe(false);
  });

  it('rejects repetitive passwords', () => {
    expect(validatePasswordStrength('aaaaaaaaaaaaaaab').ok).toBe(false);
  });
});

describe('Argon2 concurrency cap', () => {
  afterEach(() => {
    configurePasswordHashing({ maxConcurrent: 4, maxQueued: 16, maxWaitMs: 5_000 });
  });

  it('refuses at once when every slot is busy and the queue is full', async () => {
    configurePasswordHashing({ maxConcurrent: 1, maxQueued: 1, maxWaitMs: 5_000 });
    const results = await Promise.allSettled([
      hashPassword('first long password here'),
      hashPassword('second long password here'),
      hashPassword('third long password here'),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected']);
    const third = results[2];
    expect(third?.status === 'rejected' && third.reason).toBeInstanceOf(PasswordHashBusyError);
    expect(passwordHashLoad()).toEqual({ active: 0, queued: 0 });
  });

  it('gives up on a queued caller after the wait limit', async () => {
    configurePasswordHashing({ maxConcurrent: 1, maxQueued: 4, maxWaitMs: 1 });
    const results = await Promise.allSettled([
      hashPassword('first long password here'),
      hashPassword('second long password here'),
    ]);
    expect(results[0]?.status).toBe('fulfilled');
    expect(results[1]?.status).toBe('rejected');
    expect(passwordHashLoad()).toEqual({ active: 0, queued: 0 });
  });
});
