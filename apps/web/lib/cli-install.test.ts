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
    expect(cliCommands('https://shiplua.com')).toEqual({
      windows:
        'irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1',
      mac: 'curl -fsSL https://shiplua.com/cli/install.sh | sh',
      file: 'https://shiplua.com/cli/shiplua.mjs',
    });
  });
});
