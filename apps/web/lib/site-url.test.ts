import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SITE_URL, siteUrl } from './site-url';

describe('siteUrl', () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  afterEach(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  });

  it('defaults to the future production domain', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.SITE_URL;
    expect(siteUrl()).toBe(DEFAULT_SITE_URL);
  });

  it('uses a configured origin and drops a trailing slash', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://luaflow-web.onrender.com/';
    expect(siteUrl()).toBe('https://luaflow-web.onrender.com');
  });
});
