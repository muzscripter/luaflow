import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Key management port. Production: AWS KMS adapter. Development: LocalDevKms. */
export interface KmsPort {
  readonly keyId: string;
  generateDataKey(): Promise<{ plaintext: Buffer; encrypted: Buffer }>;
  decryptDataKey(encrypted: Buffer, keyId: string): Promise<Buffer>;
}

export interface EncryptedEnvelope {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  encryptedDataKey: Buffer;
  kmsKeyId: string;
}

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;

/** Additional authenticated data binding a ciphertext to its tenant and row. */
export function buildSecretAad(orgId: string, secretId: string, kind: string): Buffer {
  return Buffer.from(`lf:v1:${orgId}:${secretId}:${kind}`, 'utf8');
}

export class EnvelopeEncryptor {
  constructor(private readonly kms: KmsPort) {}

  async encrypt(plaintext: Buffer, aad: Buffer): Promise<EncryptedEnvelope> {
    const dataKey = await this.kms.generateDataKey();
    try {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, dataKey.plaintext, iv);
      cipher.setAAD(aad);
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return {
        ciphertext,
        iv,
        authTag: cipher.getAuthTag(),
        encryptedDataKey: dataKey.encrypted,
        kmsKeyId: this.kms.keyId,
      };
    } finally {
      dataKey.plaintext.fill(0);
    }
  }

  async decrypt(envelope: EncryptedEnvelope, aad: Buffer): Promise<Buffer> {
    const dataKey = await this.kms.decryptDataKey(envelope.encryptedDataKey, envelope.kmsKeyId);
    try {
      const decipher = createDecipheriv(ALGORITHM, dataKey, envelope.iv);
      decipher.setAAD(aad);
      decipher.setAuthTag(envelope.authTag);
      return Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]);
    } finally {
      dataKey.fill(0);
    }
  }
}

/**
 * DEVELOPMENT ONLY. Wraps data keys with a local AES-256-GCM master key.
 * Refuses to construct in production so it can never protect real customer secrets.
 */
export class LocalDevKms implements KmsPort {
  readonly keyId = 'local-dev-kms:v1';
  private readonly masterKey: Buffer;

  constructor(masterKeyBase64: string, nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('LocalDevKms must not be used in production. Configure the AWS KMS adapter.');
    }
    const key = Buffer.from(masterKeyBase64, 'base64');
    if (key.length !== KEY_BYTES) {
      throw new Error('LOCAL_DEV_KMS_KEY must be 32 bytes, base64 encoded.');
    }
    this.masterKey = key;
  }

  generateDataKey(): Promise<{ plaintext: Buffer; encrypted: Buffer }> {
    const plaintext = randomBytes(KEY_BYTES);
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.masterKey, iv);
    const wrapped = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    // Layout: iv(12) | tag(16) | wrapped key(32)
    const encrypted = Buffer.concat([iv, cipher.getAuthTag(), wrapped]);
    return Promise.resolve({ plaintext, encrypted });
  }

  decryptDataKey(encrypted: Buffer, keyId: string): Promise<Buffer> {
    if (keyId !== this.keyId) {
      return Promise.reject(new Error(`Unknown key id for LocalDevKms: ${keyId}`));
    }
    const iv = encrypted.subarray(0, IV_BYTES);
    const tag = encrypted.subarray(IV_BYTES, IV_BYTES + 16);
    const wrapped = encrypted.subarray(IV_BYTES + 16);
    const decipher = createDecipheriv(ALGORITHM, this.masterKey, iv);
    decipher.setAuthTag(tag);
    return Promise.resolve(Buffer.concat([decipher.update(wrapped), decipher.final()]));
  }
}

const SEALED_VERSION = 1;

/**
 * Packs an envelope into one buffer for single-column storage:
 * version | iv(12) | tag(16) | key length (u16) | encrypted key | key id (utf8) length (u16) | key id | ciphertext
 */
export function sealEnvelope(envelope: EncryptedEnvelope): Buffer {
  const keyId = Buffer.from(envelope.kmsKeyId, 'utf8');
  const header = Buffer.alloc(1 + 2);
  header.writeUInt8(SEALED_VERSION, 0);
  header.writeUInt16BE(envelope.encryptedDataKey.length, 1);
  const keyIdLength = Buffer.alloc(2);
  keyIdLength.writeUInt16BE(keyId.length, 0);
  return Buffer.concat([
    header.subarray(0, 1),
    envelope.iv,
    envelope.authTag,
    header.subarray(1),
    envelope.encryptedDataKey,
    keyIdLength,
    keyId,
    envelope.ciphertext,
  ]);
}

export function openSealedEnvelope(sealed: Uint8Array): EncryptedEnvelope {
  const buffer = Buffer.from(sealed);
  if (buffer.readUInt8(0) !== SEALED_VERSION) {
    throw new Error('Unknown sealed envelope version');
  }
  let offset = 1;
  const iv = buffer.subarray(offset, (offset += IV_BYTES));
  const authTag = buffer.subarray(offset, (offset += 16));
  const keyLength = buffer.readUInt16BE(offset);
  offset += 2;
  const encryptedDataKey = buffer.subarray(offset, (offset += keyLength));
  const keyIdLength = buffer.readUInt16BE(offset);
  offset += 2;
  const kmsKeyId = buffer.subarray(offset, (offset += keyIdLength)).toString('utf8');
  const ciphertext = buffer.subarray(offset);
  return { iv, authTag, encryptedDataKey, kmsKeyId, ciphertext };
}
