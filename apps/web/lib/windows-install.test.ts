import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cliCommands } from './cli-install';
import { installCommands } from './studio';

const root = fileURLToPath(new URL('../../../', import.meta.url));

describe('Windows install instructions', () => {
  it('downloads to a literal PowerShell TEMP path before running a separate process', () => {
    expect(cliCommands('https://shiplua.com').windows.split('\n')).toEqual([
      'irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1',
      'powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1',
    ]);
    expect(installCommands('https://shiplua.com').windows.split('\n')).toEqual([
      'irm https://shiplua.com/studio/install.ps1 -OutFile $env:TEMP\\shiplua-plugin-install.ps1',
      'powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-plugin-install.ps1',
    ]);
  });

  it('keeps source and shipped assets free of PowerShell executable pipes', () => {
    const offenders: string[] = [];
    for (const directory of ['apps', 'packages', 'docs']) {
      for (const entry of readdirSync(join(root, directory), {
        recursive: true,
        withFileTypes: true,
      })) {
        if (entry.name.endsWith('.test.ts')) continue;
        if (!entry.isFile() || !/\.(ts|tsx|luau|md|mjs)$/.test(entry.name)) continue;
        const path = join(entry.parentPath, entry.name);
        if (/[/\\](node_modules|dist|\.next)[/\\]/.test(path)) continue;
        if (/\|\s*(?:iex\b|Invoke-Expression\b)/i.test(readFileSync(path, 'utf8'))) {
          offenders.push(path.slice(root.length));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
