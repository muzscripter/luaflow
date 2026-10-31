import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM build script without types
import { bundle, GENERATED, generatedModule } from '../scripts/build.mjs';

describe('CLI bundle', () => {
  it('produces the same artifact outside the package working directory', async () => {
    const source = await (bundle as () => Promise<string>)();
    const elsewhere = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        'const { bundle } = await import(process.argv[1]); process.stdout.write(await bundle());',
        new URL('../scripts/build.mjs', import.meta.url).href,
      ],
      { cwd: tmpdir(), encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 },
    );
    expect(elsewhere).toBe(source);
  });

  it('is one file with no imports outside Node, and matches the copy the website serves', async () => {
    const source = await (bundle as () => Promise<string>)();
    expect(source.startsWith('#!/usr/bin/env node')).toBe(true);
    const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((match) => match[1]);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((name) => name?.startsWith('node:'))).toBe(true);
    expect(readFileSync(GENERATED as string, 'utf8')).toBe(
      (generatedModule as (s: string) => string)(source),
    );
  });

  it('never asks for a Roblox cookie or password', async () => {
    const source = await (bundle as () => Promise<string>)();
    expect(source).not.toMatch(/ROBLOSECURITY|password\s*[:=]/i);
  });
});
