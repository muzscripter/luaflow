import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** Key management port. Production: SecretKeyKms (or a managed KMS later). Development: LocalDevKms. */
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
      throw new Error('LocalDevKms must not be used in production. Set SHIPLUA_KMS_KEYS instead.');
    }
    const key = Buffer.from(masterKeyBase64, 'base64');
    if (key.length !== KEY_BYTES) {
      throw new Error('LOCAL_DEV_KMS_KEY must be 32 bytes, base64 encoded.');
    }
    this.masterKey = key;
  }

  generateDataKey(): Promise<{ plaintext: Buffer; encrypted: Buffer }> {
    return Promise.resolve(wrapDataKey(this.masterKey));
  }

  decryptDataKey(encrypted: Buffer, keyId: string): Promise<Buffer> {
    if (keyId !== this.keyId) {
      return Promise.reject(new Error(`Unknown key id for LocalDevKms: ${keyId}`));
    }
    return Promise.resolve(unwrapDataKey(this.masterKey, encrypted));
  }
}

/** Layout of a wrapped data key: iv(12) | tag(16) | wrapped key(32). */
function wrapDataKey(masterKey: Buffer): { plaintext: Buffer; encrypted: Buffer } {
  const plaintext = randomBytes(KEY_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, masterKey, iv);
  const wrapped = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { plaintext, encrypted: Buffer.concat([iv, cipher.getAuthTag(), wrapped]) };
}

function unwrapDataKey(masterKey: Buffer, encrypted: Buffer): Buffer {
  const iv = encrypted.subarray(0, IV_BYTES);
  const tag = encrypted.subarray(IV_BYTES, IV_BYTES + 16);
  const wrapped = encrypted.subarray(IV_BYTES + 16);
  const decipher = createDecipheriv(ALGORITHM, masterKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(wrapped), decipher.final()]);
}

/**
 * Production key service for a single-provider deployment: master keys held in a hosting
 * secret (SHIPLUA_KMS_KEYS), separate from the database, wrap a fresh data key per secret.
 * The first key encrypts; older keys only decrypt, so a key can be rotated without breaking
 * stored secrets. Key ids carry a fingerprint, never the key. A managed KMS (AWS) can replace
 * it later: envelopes record which key wrapped them.
 */
export class SecretKeyKms implements KmsPort {
  readonly keyId: string;
  private readonly keys: Map<string, Buffer>;
  private readonly active: Buffer;

  constructor(masterKeysBase64: readonly string[]) {
    if (masterKeysBase64.length === 0) throw new Error('SecretKeyKms needs at least one key.');
    this.keys = new Map();
    for (const value of masterKeysBase64) {
      const key = Buffer.from(value, 'base64');
      if (key.length !== KEY_BYTES) {
        throw new Error('SHIPLUA_KMS_KEYS entries must be 32 bytes, base64 encoded.');
      }
      this.keys.set(SecretKeyKms.idFor(key), key);
    }
    this.active = Buffer.from(masterKeysBase64[0] as string, 'base64');
    this.keyId = SecretKeyKms.idFor(this.active);
  }

  static idFor(key: Buffer): string {
    return `secret-key:${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
  }

  generateDataKey(): Promise<{ plaintext: Buffer; encrypted: Buffer }> {
    return Promise.resolve(wrapDataKey(this.active));
  }

  decryptDataKey(encrypted: Buffer, keyId: string): Promise<Buffer> {
    const key = this.keys.get(keyId);
    if (!key) return Promise.reject(new Error(`Unknown key id for SecretKeyKms: ${keyId}`));
    return Promise.resolve(unwrapDataKey(key, encrypted));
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
