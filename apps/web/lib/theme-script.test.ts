import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { THEME_KEY, THEME_SCRIPT, serverPalette, serverTheme, themeCookie } from './theme-script';

describe('server-side dashboard theme', () => {
  it('uses the saved choice, and the browser hint for "system"', () => {
    expect(serverTheme('light', null)).toBe('light');
    expect(serverTheme('dark', 'light')).toBe('dark');
    expect(serverTheme('system', 'light')).toBe('light');
    expect(serverTheme('system', null)).toBeUndefined(); // only the browser can tell
    expect(serverTheme(undefined, null)).toBe('dark'); // the default
    expect(serverTheme('nonsense', null)).toBeUndefined();
    expect(serverTheme('classic', 'dark')).toBe('light');
    expect(serverPalette('classic')).toBe('classic');
    expect(serverPalette('light')).toBeUndefined();
  });

  it('writes a site-wide, same-site cookie', () => {
    expect(themeCookie('light')).toBe('lf-theme=light; Path=/; Max-Age=31536000; SameSite=Lax');
  });
});

describe('pre-paint script', () => {
  function run(path: string, saved: string | null, cookie = '', prefersLight = false) {
    const dataset: Record<string, string> = {};
    const document = { documentElement: { dataset }, cookie };
    runInNewContext(THEME_SCRIPT, {
      location: { pathname: path },
      localStorage: { getItem: (key: string) => (key === THEME_KEY ? saved : null) },
      matchMedia: () => ({ matches: prefersLight }),
      document,
    });
    return { theme: dataset.theme, palette: dataset.palette, cookie: document.cookie };
  }

  it('applies the saved dashboard theme to <html>', () => {
    expect(run('/app/studio', 'dark').theme).toBe('dark');
    expect(run('/app', null).theme).toBe('dark');
    expect(run('/app/studio', 'system', '', true).theme).toBe('light');
  });

  it('applies the saved theme and copies an older choice into the cookie', () => {
    expect(run('/app/studio', 'light')).toEqual({
      theme: 'light',
      palette: undefined,
      cookie: 'lf-theme=light; Path=/; Max-Age=31536000; SameSite=Lax',
    });
  });

  it('treats classic blue as a light theme with a palette flag', () => {
    expect(run('/app/studio', 'classic')).toEqual({
      theme: 'light',
      palette: 'classic',
      cookie: 'lf-theme=classic; Path=/; Max-Age=31536000; SameSite=Lax',
    });
    expect(run('/app/studio', 'bogus').theme).toBe('dark');
  });

  it('leaves an up-to-date cookie and the marketing site alone', () => {
    expect(run('/app', 'dark', 'lf-theme=dark').cookie).toBe('lf-theme=dark');
    expect(run('/pricing', 'light').theme).toBeUndefined();
  });

  it('does not force the sidebar or frame into one theme', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/^\.app-sidebar\s*\{/m);
    expect(css).not.toMatch(/html\[data-theme='light'\] \.app-frame/);
  });
});
