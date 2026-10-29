import { describe, expect, it } from 'vitest';
import { browserApiOrigin } from './api-origin';
import { connectSrc, contentSecurityPolicy } from './csp';

describe('API origin', () => {
  it('stays on the site in production when no public API origin is set', () => {
    expect(browserApiOrigin('production', undefined)).toBeNull();
    expect(connectSrc('production', undefined)).toBe(
      "'self' https://shiplua.com https://luaflow-web.onrender.com",
    );
  });

  it('ignores a localhost API origin in production', () => {
    expect(browserApiOrigin('production', 'http://localhost:4000')).toBeNull();
    expect(connectSrc('production', 'http://localhost:4000')).toBe(
      "'self' https://shiplua.com https://luaflow-web.onrender.com",
    );
  });

  it.each([
    'https://localhost.:4000',
    'https://api.localhost:4000',
    'https://127.0.0.2:4000',
    'https://127.1:4000',
    'https://[::1]:4000',
    'https://[::ffff:127.0.0.1]:4000',
    'https://0.0.0.0:4000',
    'http://api.example.com',
    'https://api.example.com; connect-src *',
    'not a URL',
  ])('ignores unsafe production API configuration: %s', (value) => {
    expect(browserApiOrigin('production', value)).toBeNull();
    expect(connectSrc('production', value)).toBe(
      "'self' https://shiplua.com https://luaflow-web.onrender.com",
    );
  });

  it('keeps product API calls on the current host and permits an independent API origin', () => {
    expect(browserApiOrigin('production', 'https://luaflow-web.onrender.com/')).toBeNull();
    expect(browserApiOrigin('production', 'https://shiplua.com')).toBeNull();
    expect(browserApiOrigin('production', 'https://api.example.com')).toBe(
      'https://api.example.com',
    );
    expect(connectSrc('production', 'https://luaflow-web.onrender.com')).toBe(
      "'self' https://shiplua.com https://luaflow-web.onrender.com",
    );
  });

  it('talks to the local API in development', () => {
    expect(browserApiOrigin('development', undefined)).toBe('http://localhost:4000');
    expect(connectSrc('development', undefined)).toContain('ws:');
  });
});

describe('content security policy', () => {
  it('uses a nonce for every page and never allows script unsafe-inline', () => {
    const csp = contentSecurityPolicy({
      nonce: 'abc',
      nodeEnv: 'production',
      apiOrigin: undefined,
    });
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain('localhost');
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it('allows eval only in development', () => {
    const prod = contentSecurityPolicy({ nonce: 'n', nodeEnv: 'production' });
    const dev = contentSecurityPolicy({ nonce: 'n', nodeEnv: 'development' });
    expect(prod).not.toContain('unsafe-eval');
    expect(dev).toContain('unsafe-eval');
  });
});
