import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  EnvelopeEncryptor,
  LocalDevKms,
  SecretKeyKms,
  buildSecretAad,
  openSealedEnvelope,
  sealEnvelope,
} from './envelope.js';

const key = randomBytes(32).toString('base64');

describe('EnvelopeEncryptor with LocalDevKms', () => {
  const encryptor = new EnvelopeEncryptor(new LocalDevKms(key, 'test'));
  const aad = buildSecretAad('org-1', 'secret-1', 'ROBLOX_API_KEY');

  it('round-trips plaintext', async () => {
    const envelope = await encryptor.encrypt(Buffer.from('super-secret-api-key'), aad);
    expect(envelope.ciphertext.toString('utf8')).not.toContain('super-secret');
    expect(envelope.iv).toHaveLength(12);
    expect(envelope.authTag).toHaveLength(16);
    const plaintext = await encryptor.decrypt(envelope, aad);
    expect(plaintext.toString('utf8')).toBe('super-secret-api-key');
  });

  it('fails when the ciphertext is moved to another tenant (AAD mismatch)', async () => {
    const envelope = await encryptor.encrypt(Buffer.from('value'), aad);
    await expect(
      encryptor.decrypt(envelope, buildSecretAad('org-2', 'secret-1', 'ROBLOX_API_KEY')),
    ).rejects.toThrow();
  });

  it('fails when the ciphertext is tampered with', async () => {
    const envelope = await encryptor.encrypt(Buffer.from('value'), aad);
    envelope.ciphertext[0] = envelope.ciphertext[0]! ^ 0xff;
    await expect(encryptor.decrypt(envelope, aad)).rejects.toThrow();
  });

  it('seals an envelope into one buffer and opens it again', async () => {
    const envelope = await encryptor.encrypt(Buffer.from('pkce-verifier'), aad);
    const opened = openSealedEnvelope(sealEnvelope(envelope));
    expect(opened.kmsKeyId).toBe(envelope.kmsKeyId);
    expect((await encryptor.decrypt(opened, aad)).toString()).toBe('pkce-verifier');
  });

  it('uses a fresh data key per secret', async () => {
    const a = await encryptor.encrypt(Buffer.from('value'), aad);
    const b = await encryptor.encrypt(Buffer.from('value'), aad);
    expect(a.encryptedDataKey.equals(b.encryptedDataKey)).toBe(false);
  });
});

describe('LocalDevKms', () => {
  it('refuses to run in production', () => {
    expect(() => new LocalDevKms(key, 'production')).toThrow(/production/);
  });

  it('requires a 32-byte key', () => {
    expect(() => new LocalDevKms(randomBytes(16).toString('base64'), 'test')).toThrow(/32 bytes/);
  });

  it('rejects unknown key ids', async () => {
    const kms = new LocalDevKms(key, 'test');
    const { encrypted } = await kms.generateDataKey();
    await expect(kms.decryptDataKey(encrypted, 'aws:other')).rejects.toThrow(/Unknown key id/);
  });
});

describe('SecretKeyKms', () => {
  const older = randomBytes(32).toString('base64');
  const newer = randomBytes(32).toString('base64');
  const aad = buildSecretAad('org-1', 'secret-1', 'ROBLOX_OAUTH');

  it('round-trips, names keys by fingerprint and decrypts with rotated-out keys', async () => {
    const before = new EnvelopeEncryptor(new SecretKeyKms([older]));
    const sealed = await before.encrypt(Buffer.from('refresh-token'), aad);
    expect(sealed.kmsKeyId).toMatch(/^secret-key:[0-9a-f]{16}$/);
    expect(sealed.kmsKeyId).not.toContain(older);

    const rotated = new SecretKeyKms([newer, older]);
    const after = new EnvelopeEncryptor(rotated);
    expect((await after.decrypt(sealed, aad)).toString()).toBe('refresh-token');
    expect((await after.encrypt(Buffer.from('x'), aad)).kmsKeyId).toBe(rotated.keyId);
    expect(rotated.keyId).not.toBe(sealed.kmsKeyId);
  });

  it('refuses unknown key ids and badly sized keys', async () => {
    const sealed = await new EnvelopeEncryptor(new SecretKeyKms([older])).encrypt(
      Buffer.from('x'),
      aad,
    );
    await expect(
      new EnvelopeEncryptor(new SecretKeyKms([newer])).decrypt(sealed, aad),
    ).rejects.toThrow(/Unknown key id/);
    expect(() => new SecretKeyKms([])).toThrow();
    expect(() => new SecretKeyKms([randomBytes(16).toString('base64')])).toThrow(/32 bytes/);
  });
});
