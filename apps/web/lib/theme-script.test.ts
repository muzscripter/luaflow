import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { THEME_KEY, THEME_SCRIPT } from './theme-script';

function run(path: string, saved: string | null, prefersLight = false) {
  const dataset: Record<string, string> = {};
  runInNewContext(THEME_SCRIPT, {
    location: { pathname: path },
    localStorage: { getItem: (key: string) => (key === THEME_KEY ? saved : null) },
    matchMedia: () => ({ matches: prefersLight }),
    document: { documentElement: { dataset } },
  });
  return dataset.theme;
}

describe('theme before first paint', () => {
  it('applies the saved dashboard theme to <html>', () => {
    expect(run('/app/studio', 'light')).toBe('light');
    expect(run('/app/studio', 'dark')).toBe('dark');
    expect(run('/app', null)).toBe('dark');
    expect(run('/app/studio', 'system', true)).toBe('light');
  });

  it('leaves the marketing site alone', () => {
    expect(run('/pricing', 'light')).toBeUndefined();
  });

  it('does not force the sidebar or frame into one theme', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/\.app-sidebar\s*\{/);
    expect(css).not.toMatch(/html\[data-theme='light'\] \.app-frame/);
  });
});
