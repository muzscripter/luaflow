import { describe, expect, it } from 'vitest';
import { cliCommands, cliMacInstaller, cliWindowsInstaller } from './cli-install';
import { SHIPLUA_CLI_SHA256 } from './generated/shiplua-cli';

describe('CLI installers', () => {
  it('download from this site, check the checksum and add both commands', () => {
    const mac = cliMacInstaller('https://shiplua.com');
    expect(mac).toContain("curl -fsSL 'https://shiplua.com/cli/shiplua.mjs'");
    expect(mac).toContain(SHIPLUA_CLI_SHA256);
    expect(mac).toContain('shiplua-mcp');
    expect(mac).toContain('Node.js 20 or newer');
    const windows = cliWindowsInstaller('https://shiplua.com');
    expect(windows).toContain("-Uri 'https://shiplua.com/cli/shiplua.mjs'");
    expect(windows).toContain(SHIPLUA_CLI_SHA256);
    expect(windows).toContain('shiplua-mcp.cmd');
    const commands = cliCommands('https://shiplua.com');
    expect(commands.windows).toBe(
      'irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1\n' +
        'powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1',
    );
    expect(commands.mac).toBe('curl -fsSL https://shiplua.com/cli/install.sh | sh');
    expect(commands.file).toBe('https://shiplua.com/cli/shiplua.mjs');
  });

  it('never runs downloaded code in memory or hides what it does on Windows', () => {
    const windows = cliWindowsInstaller('https://shiplua.com');
    expect(windows).not.toMatch(
      /\biex\b|Invoke-Expression|-EncodedCommand|-enc\b|WindowStyle|Hidden/i,
    );
    expect(windows).toContain('https://nodejs.org');
    expect(windows).toContain('Checking the download');
    expect(cliCommands('https://shiplua.com').windows).not.toMatch(/\|\s*iex/);
  });
});
