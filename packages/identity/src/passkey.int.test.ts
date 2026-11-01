import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, SEEDED_POLICY_VERSIONS } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { afterAll, describe, expect, it } from 'vitest';
import { PolicyService } from './policy.service.js';
import { IdentityService } from './identity.service.js';
import { PasskeyService } from './passkey.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

const origin = 'https://app.shiplua.test';
const audit = new AuditLogService(db);
const identity = new IdentityService(db, audit, {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  policies: new PolicyService(db, new AuditLogService(db)),
});
const passkeys = new PasskeyService(db, audit, identity, { origin });
const acceptance = {
  termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
  dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
  ageConfirmed: true as const,
};
const request = { ipAddress: '203.0.113.9', userAgent: 'vitest', requestId: 'req-passkey' };

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest();

/** A software authenticator: one ES256 key, user present and verified, "none" attestation. */
class FakeAuthenticator {
  private readonly keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  readonly credentialId = randomBytes(16);
  private counter = 0;

  constructor(private readonly rpId = new URL(origin).hostname) {}

  private authData(withKey: boolean): Buffer {
    const flags = withKey ? 0x45 : 0x05; // UP | UV (| AT)
    const count = Buffer.alloc(4);
    count.writeUInt32BE(++this.counter);
    const head = Buffer.concat([sha256(this.rpId), Buffer.from([flags]), count]);
    if (!withKey) return head;
    const jwk = this.keys.publicKey.export({ format: 'jwk' });
    const cose = isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x ?? '', 'base64url')],
        [-3, Buffer.from(jwk.y ?? '', 'base64url')],
      ]),
    );
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(this.credentialId.length);
    return Buffer.concat([head, Buffer.alloc(16), idLength, this.credentialId, cose]);
  }

  private clientData(type: string, challenge: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  create(options: Record<string, unknown>) {
    const attestation = isoCBOR.encode(
      new Map<string, unknown>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', this.authData(true)],
      ]) as never,
    );
    return {
      id: b64url(this.credentialId),
      rawId: b64url(this.credentialId),
      type: 'public-key' as const,
      response: {
        clientDataJSON: b64url(this.clientData('webauthn.create', String(options['challenge']))),
        attestationObject: b64url(attestation),
        transports: ['internal'],
      },
      clientExtensionResults: {},
    };
  }

  get(options: Record<string, unknown>) {
    const authData = this.authData(false);
    const clientData = this.clientData('webauthn.get', String(options['challenge']));
    const signature = sign(
      'sha256',
      Buffer.concat([authData, sha256(clientData)]),
      this.keys.privateKey,
    );
    return {
      id: b64url(this.credentialId),
      rawId: b64url(this.credentialId),
      type: 'public-key' as const,
      response: {
        clientDataJSON: b64url(clientData),
        authenticatorData: b64url(authData),
        signature: b64url(signature),
      },
      clientExtensionResults: {},
    };
  }
}

async function member() {
  const email = `pk-${randomUUID()}@example.com`;
  const { user } = await identity.signup(
    { email, password: 'a perfectly fine passphrase', displayName: 'Passkey User', ...acceptance },
    request,
  );
  return user;
}

async function addPasskey(userId: string, authenticator: FakeAuthenticator) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const { challengeId, options } = await passkeys.registrationOptions(user);
  return passkeys.register(
    userId,
    { challengeId, name: 'Laptop', credential: authenticator.create(options) },
    request,
  );
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy(
    (error: unknown) => error instanceof AppError && error.code === code,
  );
}

describe('passkeys', () => {
  it('adds a passkey, then signs in with it as a two-factor session', async () => {
    const user = await member();
    const authenticator = new FakeAuthenticator();
    const added = await addPasskey(user.id, authenticator);
    expect(await passkeys.list(user.id)).toEqual([added]);

    const { challengeId, options } = await passkeys.loginOptions();
    const issued = await passkeys.login(
      { challengeId, credential: authenticator.get(options) },
      request,
    );
    expect(issued.user.id).toBe(user.id);
    const session = await db.session.findUniqueOrThrow({ where: { id: issued.sessionId } });
    expect(session.mfaVerifiedAt).not.toBeNull();
    const [listed] = await passkeys.list(user.id);
    expect(listed?.lastUsedAt).not.toBeNull();
  });

  it('uses each challenge once and refuses unknown or foreign passkeys', async () => {
    const user = await member();
    const authenticator = new FakeAuthenticator();
    await addPasskey(user.id, authenticator);

    const { challengeId, options } = await passkeys.loginOptions();
    const credential = authenticator.get(options);
    await passkeys.login({ challengeId, credential }, request);
    await expectAppError(passkeys.login({ challengeId, credential }, request), 'unauthenticated');

    const stranger = new FakeAuthenticator();
    const next = await passkeys.loginOptions();
    await expectAppError(
      passkeys.login(
        { challengeId: next.challengeId, credential: stranger.get(next.options) },
        request,
      ),
      'unauthenticated',
    );

    // A passkey made for another site does not verify here.
    const phished = new FakeAuthenticator('evil.example');
    const other = await member();
    await expectAppError(addPasskey(other.id, phished), 'validation_failed');
  });

  it("removes only the caller's own passkeys", async () => {
    const owner = await member();
    const added = await addPasskey(owner.id, new FakeAuthenticator());
    const intruder = await member();
    await expectAppError(passkeys.remove(intruder.id, added.id, request), 'not_found');
    await passkeys.remove(owner.id, added.id, request);
    expect(await passkeys.list(owner.id)).toEqual([]);
  });
});
