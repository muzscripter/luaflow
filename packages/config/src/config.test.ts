import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/luaflow',
  WEB_ORIGINS: 'http://localhost:3000',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig(base);
    expect(config.api.port).toBe(4000);
    expect(config.session.ttlDays).toBe(30);
    expect(config.webOrigins).toEqual(['http://localhost:3000']);
    expect(config.isProduction).toBe(false);
  });

  it('turns Sentry on only with a valid DSN', () => {
    expect(loadConfig(base).sentry).toEqual({ dsn: undefined, release: undefined });
    expect(loadConfig({ ...base, SENTRY_DSN: '  ' }).sentry.dsn).toBeUndefined();
    expect(
      loadConfig({
        ...base,
        SENTRY_DSN: 'https://key@o1.ingest.sentry.io/2',
        RENDER_GIT_COMMIT: 'abc123',
      }).sentry,
    ).toEqual({ dsn: 'https://key@o1.ingest.sentry.io/2', release: 'abc123' });
    expect(() => loadConfig({ ...base, SENTRY_DSN: 'not a url' })).toThrow(/SENTRY_DSN/);
  });

  it('places hosted models in shipLua tiers from AI_MODEL_TIERS', () => {
    expect(loadConfig(base).assistant.modelTiers).toEqual({});
    expect(
      loadConfig({ ...base, AI_MODEL_TIERS: '{"hf/qwen-coder":"lite"}' }).assistant.modelTiers,
    ).toEqual({ 'hf/qwen-coder': 'lite' });
    expect(() => loadConfig({ ...base, AI_MODEL_TIERS: '{"x":"mega"}' })).toThrow(/AI_MODEL_TIERS/);
    expect(
      loadConfig({ ...base, AI_PLAN_TERMS: '{"FREE":{"hostedTiers":["lite","plus"]}}' }).billing
        .aiTerms,
    ).toEqual({ FREE: { hostedTiers: ['lite', 'plus'] } });
  });

  it('treats blank values as unset', () => {
    const config = loadConfig({
      ...base,
      ROBLOX_ADAPTER: '',
      ASSISTANT_PROVIDER: ' ',
      REDIS_URL: '',
    });
    expect(config.redisUrl).toBeUndefined();
  });

  it('normalizes origins and splits lists', () => {
    const config = loadConfig({
      ...base,
      WEB_ORIGINS: 'https://app.example.com/, https://b.example.com',
    });
    expect(config.webOrigins).toEqual(['https://app.example.com', 'https://b.example.com']);
  });

  it('rejects a missing database url without echoing values', () => {
    try {
      loadConfig({ WEB_ORIGINS: 'http://localhost:3000' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).message).toContain('DATABASE_URL');
    }
  });

  it('does not leak secret values in error messages', () => {
    try {
      loadConfig({ ...base, DATABASE_URL: 'mysql://user:supersecret@db/x' });
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain('supersecret');
    }
  });

  it('enforces production safety rules', () => {
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'false',
        REDIS_URL: 'redis://localhost:6379',
      }),
    ).toThrow(/SESSION_COOKIE_SECURE/);
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', REDIS_URL: 'redis://localhost:6379' }),
    ).toThrow(/https/);
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGINS: 'https://app.example.com' }),
    ).toThrow(/REDIS_URL/);
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'true',
        REDIS_URL: 'redis://localhost:6379',
        WEB_ORIGINS: 'https://app.example.com',
        SHOWCASE_SOURCE: 'demo',
      }),
    ).toThrow(/SHOWCASE_SOURCE/);
  });

  it('derives the app url and validates mail settings', () => {
    expect(loadConfig(base).appUrl).toBe('http://localhost:3000');
    expect(loadConfig({ ...base, APP_URL: 'http://localhost:3000/app/' }).appUrl).toBe(
      'http://localhost:3000',
    );
    expect(() => loadConfig({ ...base, SMTP_URL: 'smtps://u:p@mail.example.com:465' })).toThrow(
      /MAIL_FROM/,
    );
    expect(() => loadConfig({ ...base, SMTP_URL: 'https://mail.example.com' })).toThrow(/SMTP_URL/);
    try {
      loadConfig({ ...base, SMTP_URL: 'smtps://user:hunter2@mail.example.com:465' });
    } catch (error) {
      expect((error as Error).message).not.toContain('hunter2');
    }
  });

  it('accepts a local KMS key only outside production and only at full length', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    expect(loadConfig({ ...base, LOCAL_DEV_KMS_KEY: key }).kms.localDevKey).toBe(key);
    expect(() => loadConfig({ ...base, LOCAL_DEV_KMS_KEY: 'c2hvcnQ=' })).toThrow(/32 bytes/);
    expect(loadConfig({ ...base, LOCAL_DEV_KMS_KEY: '' }).kms.localDevKey).toBeUndefined();
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'true',
        WEB_ORIGINS: 'https://app.example.com',
        REDIS_URL: 'redis://localhost:6379',
        LOCAL_DEV_KMS_KEY: key,
      }),
    ).toThrow(/must not be set in production/);
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'true',
        WEB_ORIGINS: 'https://app.example.com',
        REDIS_URL: 'redis://localhost:6379',
      }),
    ).toThrow(/SHIPLUA_KMS_KEYS/);
    expect(
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'true',
        WEB_ORIGINS: 'https://app.example.com',
        REDIS_URL: 'redis://localhost:6379',
        SHIPLUA_KMS_KEYS: key,
      }).kms.secretKeys,
    ).toEqual([key]);
  });

  it('picks the assistant provider and needs a key for Claude', () => {
    expect(loadConfig(base).assistant).toMatchObject({
      provider: 'mock',
      model: 'claude-haiku-5-5',
      models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    });
    expect(loadConfig({ ...base, ANTHROPIC_API_KEY: 'sk-test' }).assistant.provider).toBe(
      'anthropic',
    );
    expect(() => loadConfig({ ...base, ASSISTANT_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
  });

  it('meters AI by default and keeps payments off without a Stripe key', () => {
    const config = loadConfig(base);
    expect(config.billing).toMatchObject({
      metering: true,
      creditMarkup: 1.5,
      maxConcurrentJobs: 3,
      stripe: null,
    });
    expect(config.platformAdmins).toEqual([]);
    expect(config.roblox.oauthReviewed).toBe(false);
    expect(config.mfaRequirePrivileged).toBe(false);
    expect(
      loadConfig({ ...base, PLATFORM_ADMIN_EMAILS: 'Owner@Example.com, ops@example.com' })
        .platformAdmins,
    ).toEqual(['owner@example.com', 'ops@example.com']);
    expect(
      loadConfig({ ...base, ROBLOX_OAUTH_REVIEWED: 'true', MFA_REQUIRE_PRIVILEGED: 'true' }),
    ).toMatchObject({ roblox: { oauthReviewed: true }, mfaRequirePrivileged: true });
  });

  it('refuses live Stripe keys until the owner allows them', () => {
    const test = loadConfig({
      ...base,
      STRIPE_SECRET_KEY: `sk_test_${'x'.repeat(24)}`,
      STRIPE_PRICE_CREATOR: 'price_creator',
    });
    expect(test.billing.stripe).toMatchObject({
      mode: 'test',
      prices: { CREATOR: 'price_creator' },
    });
    const live = { ...base, STRIPE_SECRET_KEY: `sk_live_${'x'.repeat(24)}` };
    let message = '';
    try {
      loadConfig(live);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/STRIPE_ALLOW_LIVE/);
    expect(message).not.toContain('x'.repeat(24));
    expect(loadConfig({ ...live, STRIPE_ALLOW_LIVE: 'true' }).billing.stripe?.mode).toBe('live');
    expect(() => loadConfig({ ...base, STRIPE_SECRET_KEY: 'nope' })).toThrow(ConfigError);
  });

  it('picks the Roblox adapter and never echoes the client secret', () => {
    expect(loadConfig(base).roblox).toMatchObject({
      adapter: 'mock',
      redirectUri: 'http://localhost:4000/v1/connections/roblox/oauth/callback',
    });
    const withClient = loadConfig({
      ...base,
      ROBLOX_OAUTH_CLIENT_ID: '123',
      ROBLOX_OAUTH_CLIENT_SECRET: 'RBX-super-secret',
    });
    expect(withClient.roblox.adapter).toBe('http');
    try {
      loadConfig({ ...base, ROBLOX_ADAPTER: 'http', ROBLOX_OAUTH_CLIENT_ID: '123' });
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).toMatch(/ROBLOX_OAUTH_CLIENT_SECRET/);
    }
    try {
      loadConfig({
        ...base,
        ROBLOX_ADAPTER: 'nope',
        ROBLOX_OAUTH_CLIENT_SECRET: 'RBX-super-secret',
      });
    } catch (error) {
      expect((error as Error).message).not.toContain('RBX-super-secret');
    }
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'true',
        WEB_ORIGINS: 'https://app.example.com',
        REDIS_URL: 'redis://localhost:6379',
        ROBLOX_ADAPTER: 'mock',
      }),
    ).toThrow(/mock adapter/);
  });
});
