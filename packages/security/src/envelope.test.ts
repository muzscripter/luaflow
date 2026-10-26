import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  EnvelopeEncryptor,
  LocalDevKms,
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
