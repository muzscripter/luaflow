import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every .ts/.tsx file under the dashboard and its components (not the marketing site). */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'site' || name === '(site)' ? [] : files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('Agents wording', () => {
  it('names the feature Agents: no "the Brain" or "shipLua agent" in app copy', () => {
    const root = join(__dirname, '..');
    const offenders = [
      ...files(join(root, 'app', 'app')),
      ...files(join(root, 'components')),
    ].flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
        .filter((line) => /\bthe Brain\b|shipLua agent/i.test(line))
        .map((line) => `${path}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
