import { loadConfig } from '@luaflow/config';
import { describe, expect, it } from 'vitest';
import { serviceStatus } from './service-status.js';

const base = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  WEB_ORIGINS: 'https://app.example.com',
  SESSION_COOKIE_SECURE: 'true',
  // Production refuses to boot without keys; tests still pass kmsAvailable separately.
  SHIPLUA_KMS_KEYS: Buffer.alloc(32, 7).toString('base64'),
};

describe('serviceStatus', () => {
  it('reports missing email and key service without leaking anything', () => {
    const status = serviceStatus(loadConfig({ ...base, ASSISTANT_PROVIDER: 'off' }), false);
    const byId = Object.fromEntries(status.services.map((s) => [s.id, s.state]));
    expect(byId['email']).toBe('missing');
    expect(byId['key_service']).toBe('missing');
    expect(byId['payments']).toBe('off');
  });

  it('never includes secret values in its output', () => {
    const config = loadConfig({
      ...base,
      SMTP_URL: 'smtps://user:hunter2-smtp@mail.example.com:465',
      MAIL_FROM: 'ShipLua <a@example.com>',
      ANTHROPIC_API_KEY: 'sk-ant-secret-value-123',
      STRIPE_SECRET_KEY: 'sk_test_secretvalue123', // gitleaks:allow (fake test value)
      STRIPE_WEBHOOK_SECRET: 'whsec_secretvalue123',
    });
    const text = JSON.stringify(serviceStatus(config, true));
    for (const secret of [
      'hunter2',
      'sk-ant-secret',
      'sk_test_secret',
      'whsec_secret',
      'mail.example.com',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain('"email","state":"configured"');
  });
});
