import { describe, expect, it } from 'vitest';
import { installCommands } from './studio';
import { macInstaller, pluginFile, safeOrigin, windowsInstaller } from './studio-install';

describe('studio install', () => {
  it('fills the API address into the plugin', () => {
    const file = pluginFile('https://api.luaflow.example');
    expect(file).toContain('apiBase = "https://api.luaflow.example"');
    expect(file).not.toContain('__LUAFLOW_API_BASE__');
  });

  it('refuses anything but a plain origin', () => {
    expect(safeOrigin("https://x.example'; rm -rf ~", 'https://ok.example')).toBe(
      'https://ok.example',
    );
    expect(safeOrigin('http://localhost:3000/', 'x')).toBe('http://localhost:3000');
    expect(pluginFile('javascript:alert(1)')).toContain('apiBase = "http://localhost:4000"');
  });

  it('writes installers that only download the plugin into the Plugins folder', () => {
    expect(windowsInstaller('https://app.example')).toContain(
      "-Uri 'https://app.example/studio/ShipLua.rbxmx'",
    );
    expect(macInstaller('https://app.example')).toContain('Documents/Roblox/Plugins');
    expect(installCommands('https://app.example').windows).toBe(
      'irm https://app.example/studio/install.ps1 | iex',
    );
  });
});
