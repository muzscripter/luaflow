import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, SEEDED_POLICY_VERSIONS, type IdentityProviderId } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { afterAll, describe, expect, it } from 'vitest';
import { IdentityService } from './identity.service.js';
import type { ExternalProfile, IdentityProviderPort } from './oidc.js';
import { PolicyService } from './policy.service.js';
import { SocialSignInError, SocialSignInService, type SocialResult } from './social.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const identity = new IdentityService(db, audit, {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  policies: new PolicyService(db, audit),
});
const acceptance = {
  termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
  dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
  ageConfirmed: true as const,
};
const request = { ipAddress: '203.0.113.9', userAgent: 'vitest', requestId: 'req-social' };

/** Fake provider: the "code" is the profile to return, so each test picks who signs in. */
class FakeProvider implements IdentityProviderPort {
  readonly profiles = new Map<string, ExternalProfile>();
  constructor(readonly id: IdentityProviderId) {}
  authorizationUrl(params: { state: string; nonce: string; codeChallenge: string }) {
    return `https://${this.id}.example/authorize?state=${params.state}&challenge=${params.codeChallenge}`;
  }
  complete(code: string): Promise<ExternalProfile> {
    const profile = this.profiles.get(code);
    return profile ? Promise.resolve(profile) : Promise.reject(new Error('bad code'));
  }
}
const roblox = new FakeProvider('roblox');
const social = new SocialSignInService(db, audit, identity, { providers: [roblox] });

afterAll(async () => {
  await db.$disconnect();
});

/** Runs a whole browser round trip: begin, then come back with the matching state. */
async function signInWith(
  provider: FakeProvider,
  profile: ExternalProfile,
  options: { link?: string; next?: string } = {},
): Promise<SocialResult> {
  const begun = social.begin(
    provider.id,
    options.link
      ? { kind: 'link', userId: options.link, next: '/app/settings' }
      : { kind: 'login', next: options.next ?? '/app' },
  );
  const state = new URL(begun.url).searchParams.get('state') ?? '';
  const code = randomUUID();
  provider.profiles.set(code, profile);
  return social.complete({
    provider: provider.id,
    code,
    state,
    error: undefined,
    cookie: begun.cookie,
    currentUserId: options.link ?? null,
    request,
  });
}

const robloxProfile = (): ExternalProfile => ({
  subject: String(Math.floor(Math.random() * 1e12)),
  email: null,
  emailVerified: false,
  name: 'Builderman',
  label: 'builderman',
});
/** A passwordless account whose only way in is Roblox. */
async function robloxOnlyUser() {
  const result = await signInWith(roblox, robloxProfile());
  if (result.kind !== 'needs_email') throw new Error('expected needs_email');
  return social.finishSignup(
    result.ticket,
    { email: `r-${randomUUID()}@example.com`, displayName: 'Builder', ...acceptance },
    request,
  );
}

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('SocialSignInService', () => {
  it('refuses a callback whose state does not match the browser cookie', async () => {
    const begun = social.begin('roblox', { kind: 'login', next: '/app' });
    const error = await rejection(
      social.complete({
        provider: 'roblox',
        code: 'x',
        state: 'not-the-state',
        error: undefined,
        cookie: begun.cookie,
        currentUserId: null,
        request,
      }),
    );
    expect(error).toBeInstanceOf(SocialSignInError);
    expect((error as SocialSignInError).code).toBe('oauth_failed');
  });

  it('offers only Roblox and hides identities left over from Google sign-in', async () => {
    expect(social.available()).toEqual(['roblox']);
    const user = await robloxOnlyUser();
    await db.externalIdentity.create({
      data: { id: randomUUID(), userId: user.user.id, provider: 'GOOGLE', subject: randomUUID() },
    });
    const methods = await social.methods(user.user.id);
    expect(methods.identities.map((i) => i.provider)).toEqual(['roblox']);
    expect(methods.available).toEqual(['roblox']);
    // With no password, the old Google row is not another way in: Roblox must stay.
    const last = await rejection(social.unlink(user.user.id, 'roblox', request));
    expect((last as AppError).code).toBe('conflict');
  });

  it('asks a first Roblox sign-in for an email, then creates the account', async () => {
    const profile = robloxProfile();
    const result = await signInWith(roblox, profile);
    expect(result.kind).toBe('needs_email');
    if (result.kind !== 'needs_email') return;
    expect(await social.pendingSignup(result.ticket)).toEqual({
      provider: 'roblox',
      suggestedName: 'builderman',
    });

    const issued = await social.finishSignup(
      result.ticket,
      { email: `r-${randomUUID()}@example.com`, displayName: 'Builder', ...acceptance },
      request,
    );
    expect(issued.user.emailVerifiedAt).toBeNull();
    // The ticket is single use.
    expect(await social.pendingSignup(result.ticket)).toBeNull();
    const again = await signInWith(roblox, profile);
    expect(again.kind === 'signed_in' && again.issued.user.id).toBe(issued.user.id);
  });

  it('will not create a Roblox account on an email someone already uses', async () => {
    const taken = await identity.signup(
      {
        email: `taken-${randomUUID()}@example.com`,
        password: 'a perfectly fine passphrase',
        displayName: 'Taken',
        ...acceptance,
      },
      request,
    );
    const result = await signInWith(roblox, robloxProfile());
    if (result.kind !== 'needs_email') throw new Error('expected needs_email');
    const error = await rejection(
      social.finishSignup(
        result.ticket,
        { email: taken.user.email, displayName: 'X', ...acceptance },
        request,
      ),
    );
    expect((error as AppError).code).toBe('validation_failed');
    expect((error as AppError).message.toLowerCase()).not.toMatch(
      /already exists|taken|registered/,
    );
    // The ticket survives a failed attempt so another email can be tried.
    expect(await social.pendingSignup(result.ticket)).not.toBeNull();
  });

  it('links from settings, refuses an identity owned by someone else, and keeps one way in', async () => {
    const owner = await identity.signup(
      {
        email: `own-${randomUUID()}@example.com`,
        password: 'a perfectly fine passphrase',
        displayName: 'Owner',
        ...acceptance,
      },
      request,
    );
    const userId = owner.user.id;

    const profile = robloxProfile();
    const linked = await signInWith(roblox, profile, { link: userId });
    expect(linked).toEqual({ kind: 'linked', next: '/app/settings' });

    const other = await robloxOnlyUser();
    const stolen = await rejection(signInWith(roblox, profile, { link: other.user.id }));
    expect((stolen as SocialSignInError).code).toBe('identity_in_use');
    expect((stolen as SocialSignInError).intent).toBe('link');

    // One Roblox account per shipLua account: a second one is refused, not added.
    const second = await rejection(signInWith(roblox, robloxProfile(), { link: userId }));
    expect((second as SocialSignInError).code).toBe('provider_already_linked');
    expect((second as SocialSignInError).intent).toBe('link');
    const methods = await social.methods(userId);
    expect(methods.identities.filter((i) => i.provider === 'roblox')).toEqual([
      expect.objectContaining({ subject: profile.subject }),
    ]);

    // The owner has a password, so Roblox can go; the other account has nothing else.
    await social.unlink(userId, 'roblox', request);
    const last = await rejection(social.unlink(other.user.id, 'roblox', request));
    expect((last as AppError).code).toBe('conflict');
  });

  it('refuses a link callback for a different signed-in user', async () => {
    const a = await robloxOnlyUser();
    const begun = social.begin('roblox', { kind: 'link', userId: a.user.id, next: '/app' });
    const state = new URL(begun.url).searchParams.get('state') ?? '';
    const code = randomUUID();
    roblox.profiles.set(code, robloxProfile());
    const error = await rejection(
      social.complete({
        provider: 'roblox',
        code,
        state,
        error: undefined,
        cookie: begun.cookie,
        currentUserId: randomUUID(),
        request,
      }),
    );
    expect((error as SocialSignInError).code).toBe('oauth_failed');
  });
});
