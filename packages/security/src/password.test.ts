import { describe, expect, it } from 'vitest';
import {
  hashPassword,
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
