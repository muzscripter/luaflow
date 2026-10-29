import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, type IdentityProviderId } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { afterAll, describe, expect, it } from 'vitest';
import { IdentityService } from './identity.service.js';
import type { ExternalProfile, IdentityProviderPort } from './oidc.js';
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
});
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
const google = new FakeProvider('google');
const social = new SocialSignInService(db, audit, identity, { providers: [roblox, google] });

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
const googleProfile = (email = `g-${randomUUID()}@example.com`): ExternalProfile => ({
  subject: randomUUID(),
  email,
  emailVerified: true,
  name: 'Gee Person',
  label: email,
});

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('SocialSignInService', () => {
  it('refuses a callback whose state does not match the browser cookie', async () => {
    const begun = social.begin('google', { kind: 'login', next: '/app' });
    const error = await rejection(
      social.complete({
        provider: 'google',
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

  it('creates a verified, passwordless account from Google and signs it in next time', async () => {
    const profile = googleProfile();
    const first = await signInWith(google, profile, { next: '/app/tasks' });
    expect(first.kind).toBe('signed_in');
    if (first.kind !== 'signed_in') return;
    expect(first.next).toBe('/app/tasks');
    expect(first.issued.user.emailVerifiedAt).not.toBeNull();
    const methods = await social.methods(first.issued.user.id);
    expect(methods.hasPassword).toBe(false);
    expect(methods.identities.map((i) => i.provider)).toEqual(['google']);

    const again = await signInWith(google, profile);
    expect(again.kind === 'signed_in' && again.issued.user.id).toBe(first.issued.user.id);
  });

  it('links Google to an existing account only when that account verified the email', async () => {
    const address = `both-${randomUUID()}@example.com`;
    const existing = await identity.signup(
      { email: address, password: 'a perfectly fine passphrase', displayName: 'Has Password' },
      request,
    );
    const refused = await rejection(signInWith(google, googleProfile(address)));
    expect((refused as SocialSignInError).code).toBe('account_exists');

    await db.user.update({
      where: { id: existing.user.id },
      data: { emailVerifiedAt: new Date() },
    });
    const linked = await signInWith(google, googleProfile(address));
    expect(linked.kind === 'signed_in' && linked.issued.user.id).toBe(existing.user.id);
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
      { email: `r-${randomUUID()}@example.com`, displayName: 'Builder' },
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
      },
      request,
    );
    const result = await signInWith(roblox, robloxProfile());
    if (result.kind !== 'needs_email') throw new Error('expected needs_email');
    const error = await rejection(
      social.finishSignup(result.ticket, { email: taken.user.email, displayName: 'X' }, request),
    );
    expect((error as AppError).code).toBe('conflict');
    // The ticket survives a failed attempt so another email can be tried.
    expect(await social.pendingSignup(result.ticket)).not.toBeNull();
  });

  it('links from settings, refuses an identity owned by someone else, and keeps one way in', async () => {
    const owner = await signInWith(google, googleProfile());
    if (owner.kind !== 'signed_in') throw new Error('expected sign-in');
    const userId = owner.issued.user.id;

    const profile = robloxProfile();
    const linked = await signInWith(roblox, profile, { link: userId });
    expect(linked).toEqual({ kind: 'linked', next: '/app/settings' });

    const other = await signInWith(google, googleProfile());
    if (other.kind !== 'signed_in') throw new Error('expected sign-in');
    const stolen = await rejection(signInWith(roblox, profile, { link: other.issued.user.id }));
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

    // Google no longer signs in, so Roblox is the only usable method and must stay.
    const only = await rejection(social.unlink(userId, 'roblox', request));
    expect((only as AppError).code).toBe('conflict');
    await social.unlink(userId, 'google', request);
    const last = await rejection(social.unlink(userId, 'roblox', request));
    expect((last as AppError).code).toBe('conflict');
  });

  it('refuses a link callback for a different signed-in user', async () => {
    const a = await signInWith(google, googleProfile());
    if (a.kind !== 'signed_in') throw new Error('expected sign-in');
    const begun = social.begin('roblox', { kind: 'link', userId: a.issued.user.id, next: '/app' });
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
