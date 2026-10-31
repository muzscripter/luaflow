import { loadConfig } from '@luaflow/config';
import { describe, expect, it } from 'vitest';
import { publicSecurityControls } from './security-controls.js';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  WEB_ORIGINS: 'http://localhost:3000',
  SESSION_COOKIE_SECURE: 'false',
};

describe('publicSecurityControls', () => {
  it('marks two-factor and Roblox unavailable without a key service', () => {
    const status = publicSecurityControls(loadConfig(base));
    expect(status).toEqual({
      twoFactor: 'unavailable',
      robloxAccess: 'unavailable',
      keyService: 'missing',
    });
  });

  it('marks two-factor live and Roblox pending when keys are set but review is not', () => {
    const key = Buffer.alloc(32, 3).toString('base64');
    const status = publicSecurityControls(
      loadConfig({ ...base, LOCAL_DEV_KMS_KEY: key, ROBLOX_OAUTH_REVIEWED: 'false' }),
    );
    expect(status).toEqual({
      twoFactor: 'live',
      robloxAccess: 'pending_approval',
      keyService: 'configured',
    });
  });

  it('marks Roblox live after the owner confirms OAuth review', () => {
    const key = Buffer.alloc(32, 3).toString('base64');
    const status = publicSecurityControls(
      loadConfig({ ...base, LOCAL_DEV_KMS_KEY: key, ROBLOX_OAUTH_REVIEWED: 'true' }),
    );
    expect(status.robloxAccess).toBe('live');
    expect(status.twoFactor).toBe('live');
  });
});
