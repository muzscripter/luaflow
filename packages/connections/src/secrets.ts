import type { SecretKind, TransactionClient } from '@luaflow/db';
import { buildSecretAad, uuidv7, type EnvelopeEncryptor } from '@luaflow/security';

const EMPTY = new Uint8Array(0);

/** Envelope-encrypts a secret bound (AAD) to its org, row id and kind. */
export async function storeSecret(
  tx: TransactionClient,
  encryptor: EnvelopeEncryptor,
  input: {
    orgId: string;
    connectionId: string;
    kind: SecretKind;
    value: string;
    expiresAt?: Date | null;
  },
): Promise<void> {
  const id = uuidv7();
  const plaintext = Buffer.from(input.value, 'utf8');
  try {
    const envelope = await encryptor.encrypt(
      plaintext,
      buildSecretAad(input.orgId, id, input.kind),
    );
    await tx.encryptedSecret.create({
      data: {
        id,
        orgId: input.orgId,
        connectionId: input.connectionId,
        kind: input.kind,
        ciphertext: new Uint8Array(envelope.ciphertext),
        iv: new Uint8Array(envelope.iv),
        authTag: new Uint8Array(envelope.authTag),
        encryptedDataKey: new Uint8Array(envelope.encryptedDataKey),
        kmsKeyId: envelope.kmsKeyId,
        expiresAt: input.expiresAt ?? null,
      },
    });
  } finally {
    plaintext.fill(0);
  }
}

/** The newest live secret of a kind, decrypted, or null. */
export async function readSecret(
  tx: TransactionClient,
  encryptor: EnvelopeEncryptor,
  orgId: string,
  connectionId: string,
  kind: SecretKind,
): Promise<{ value: string; expiresAt: Date | null } | null> {
  const row = await tx.encryptedSecret.findFirst({
    where: { orgId, connectionId, kind, destroyedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (!row) {
    return null;
  }
  const plaintext = await encryptor.decrypt(
    {
      ciphertext: Buffer.from(row.ciphertext),
      iv: Buffer.from(row.iv),
      authTag: Buffer.from(row.authTag),
      encryptedDataKey: Buffer.from(row.encryptedDataKey),
      kmsKeyId: row.kmsKeyId,
    },
    buildSecretAad(orgId, row.id, row.kind),
  );
  try {
    return { value: plaintext.toString('utf8'), expiresAt: row.expiresAt };
  } finally {
    plaintext.fill(0);
  }
}

/**
 * Crypto-shreds secrets: the ciphertext and its wrapped data key are erased, so the value
 * cannot be recovered even from this row. The row stays as a record that it existed.
 */
export async function destroySecrets(
  tx: TransactionClient,
  orgId: string,
  connectionId: string,
  kinds?: readonly SecretKind[],
): Promise<number> {
  const result = await tx.encryptedSecret.updateMany({
    where: {
      orgId,
      connectionId,
      destroyedAt: null,
      ...(kinds ? { kind: { in: [...kinds] } } : {}),
    },
    data: {
      ciphertext: EMPTY,
      iv: EMPTY,
      authTag: EMPTY,
      encryptedDataKey: EMPTY,
      destroyedAt: new Date(),
    },
  });
  return result.count;
}
