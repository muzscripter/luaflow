import { chmodSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readConfig } from './config.js';
import { credentialsPath, readLogin, saveLogin } from './credentials.js';
import { deviceLogin, logout } from './login.js';

const SITE = 'https://shiplua.test';

function home(): string {
  return mkdtempSync(join(tmpdir(), 'shiplua-login-'));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('saved sign-in', () => {
  it('is private to this user and loses to SHIPLUA_TOKEN', () => {
    const dir = home();
    saveLogin(dir, { site: SITE, token: 'shiplua_saved', org: 'Studio', user: 'muz' });
    if (process.platform !== 'win32') {
      expect(statSync(credentialsPath(dir)).mode & 0o777).toBe(0o600);
    }
    const saved = readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: SITE });
    expect(saved).toMatchObject({ token: 'shiplua_saved', tokenSource: 'login' });
    const env = readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: SITE, SHIPLUA_TOKEN: 'shiplua_env' });
    expect(env).toMatchObject({ token: 'shiplua_env', tokenSource: 'env' });
    // Another site's sign-in is never sent here.
    expect(readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: 'https://other.test' }).token).toBeNull();
  });

  it.skipIf(process.platform === 'win32')('refuses a file other users can read', () => {
    const dir = home();
    saveLogin(dir, { site: SITE, token: 'shiplua_saved', org: '', user: '' });
    chmodSync(credentialsPath(dir), 0o644);
    expect(readLogin(dir, SITE)).toBeNull();
  });
});

describe('deviceLogin', () => {
  it('prints the link, waits for approval and saves the token', async () => {
    const dir = home();
    const config = readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: SITE });
    const claims = [
      { status: 'pending' },
      {
        status: 'approved',
        token: 'shiplua_new',
        identity: {
          org: { id: 'o', name: 'Studio', slug: 's' },
          user: { displayName: 'muz' },
          label: 'x',
        },
      },
    ];
    const calls: string[] = [];
    const fetcher = ((url: string) => {
      calls.push(url);
      return Promise.resolve(
        url.endsWith('/v1/cli/login')
          ? json({
              deviceCode: 'd'.repeat(43),
              userCode: 'BCDF-GHJK',
              verifyUrl: `${SITE}/app/cli?code=BCDF-GHJK`,
              expiresInSeconds: 600,
              intervalSeconds: 3,
            })
          : json(claims.shift()),
      );
    }) as typeof fetch;
    const ok = await deviceLogin(config, {
      fetcher,
      sleep: () => Promise.resolve(),
      openBrowser: () => true,
    });
    expect(ok).toBe(true);
    expect(config).toMatchObject({ token: 'shiplua_new', tokenSource: 'login' });
    expect(readLogin(dir, SITE)?.token).toBe('shiplua_new');
    expect(calls.filter((u) => u.endsWith('/claim'))).toHaveLength(2);
  });

  it('stops when the person turns it down', async () => {
    const dir = home();
    const config = readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: SITE });
    const fetcher = ((url: string) =>
      Promise.resolve(
        url.endsWith('/v1/cli/login')
          ? json({
              deviceCode: 'd'.repeat(43),
              userCode: 'BCDF-GHJK',
              verifyUrl: `${SITE}/app/cli?code=BCDF-GHJK`,
              expiresInSeconds: 600,
              intervalSeconds: 3,
            })
          : json({ status: 'denied' }),
      )) as typeof fetch;
    expect(await deviceLogin(config, { fetcher, sleep: () => Promise.resolve() })).toBe(false);
    expect(config.token).toBeNull();
    expect(readLogin(dir, SITE)).toBeNull();
  });
});

describe('logout', () => {
  it('warns when shipLua could not revoke the token', async () => {
    const dir = home();
    saveLogin(dir, { site: SITE, token: 'shiplua_saved', org: '', user: '' });
    const config = readConfig({ SHIPLUA_HOME: dir, SHIPLUA_URL: SITE });
    const warned: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((text: string) => {
      warned.push(text);
      return true;
    });
    try {
      const fetcher = (() => Promise.resolve(json({}, 500))) as unknown as typeof fetch;
      expect(await logout(config, fetcher)).toBe(0);
    } finally {
      process.stderr.write = write;
    }
    expect(warned.join('')).toMatch(/could not revoke/);
    expect(readLogin(dir, SITE)).toBeNull();
  });
});
