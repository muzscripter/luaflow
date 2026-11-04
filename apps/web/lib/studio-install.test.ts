import { describe, expect, it } from 'vitest';
import { installCommands } from './studio';
import {
  macInstaller,
  pluginFile,
  publicOrigin,
  safeOrigin,
  sdkWithEndpoint,
  servedPlugin,
  sha256Hex,
  windowsInstaller,
} from './studio-install';

describe('studio install', () => {
  it('fills the API address into the SDK, and only a safe one', () => {
    const sdk = {
      version: '0.2.0',
      files: { 'ShipLua/Config.luau': 'Config.DEFAULT_ENDPOINT = "__SHIPLUA_API_BASE__"\n' },
    };
    expect(sdkWithEndpoint(sdk, 'https://shiplua.com').files['ShipLua/Config.luau']).toBe(
      'Config.DEFAULT_ENDPOINT = "https://shiplua.com"\n',
    );
    expect(sdkWithEndpoint(sdk, 'https://x.example"; rm').files['ShipLua/Config.luau']).toContain(
      '__SHIPLUA_API_BASE__',
    );
  });

  it('fills the API address into the plugin', () => {
    const file = pluginFile('https://api.luaflow.example');
    expect(file).toContain('apiBase = filled("https://api.luaflow.example", DEFAULT_SITE)');
    expect(file).not.toContain('__SHIPLUA_API_BASE__');
  });

  it('fills the site address the plugin checks for updates', () => {
    expect(pluginFile('https://api.example', 'https://app.example')).toContain(
      'siteBase = filled("https://app.example", DEFAULT_SITE)',
    );
    // An unsafe origin is left out, and the plugin falls back to https://shiplua.com.
    expect(pluginFile('https://api.example', "https://x.example'; rm")).toContain(
      'siteBase = filled("", DEFAULT_SITE)',
    );
  });

  it('removes old and duplicate plugin copies before installing', () => {
    const windows = windowsInstaller('https://app.example');
    expect(windows).toContain("$dir = Join-Path $env:LOCALAPPDATA 'Roblox\\Plugins'");
    expect(windows).toContain("'LuaFlow.rbxmx'");
    expect(windows).toContain("-Filter 'ShipLua (*).rbxmx'");
    expect(windows).toContain('Restart Roblox Studio');
    const mac = macInstaller('https://app.example');
    expect(mac).toContain('LuaFlow.rbxmx');
    expect(mac).toContain(`"$dir"/'ShipLua ('*').rbxmx'`);
    expect(mac).toContain('Restart Roblox Studio');
  });

  it('refuses anything but a plain origin', () => {
    expect(safeOrigin("https://x.example'; rm -rf ~", 'https://ok.example')).toBe(
      'https://ok.example',
    );
    expect(safeOrigin('http://localhost:3000/', 'x')).toBe('http://localhost:3000');
    expect(pluginFile('javascript:alert(1)')).toContain(
      'apiBase = filled("http://localhost:4000", DEFAULT_SITE)',
    );
  });

  it('writes installers that only download the plugin into the Plugins folder', () => {
    expect(windowsInstaller('https://app.example')).toContain(
      "-Uri 'https://app.example/studio/ShipLua.rbxmx'",
    );
    expect(macInstaller('https://app.example')).toContain('Documents/Roblox/Plugins');
    expect(installCommands('https://app.example').windows).toBe(
      'irm https://app.example/studio/install.ps1 -OutFile $env:TEMP\\shiplua-plugin-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-plugin-install.ps1',
    );
  });

  it('uses the forwarded host, not the server address behind a proxy', () => {
    const behindProxy = new Request('https://localhost:3000/studio/install.ps1', {
      headers: { host: 'luaflow-web.onrender.com', 'x-forwarded-proto': 'https' },
    });
    expect(publicOrigin(behindProxy)).toBe('https://shiplua.com');
    const forwarded = new Request('http://localhost:3000/x', {
      headers: {
        'x-forwarded-host': 'app.example, proxy.internal',
        'x-forwarded-proto': 'https,http',
      },
    });
    expect(publicOrigin(forwarded)).toBe('https://app.example');
    const spoofed = new Request('http://localhost:3000/x', {
      headers: { host: "evil.example'; rm -rf ~" },
    });
    expect(publicOrigin(spoofed)).toBe('http://localhost:3000');
  });

  it('checksums the exact file that is served', () => {
    const request = new Request('http://localhost:3000/studio/ShipLua.rbxmx');
    expect(sha256Hex(servedPlugin(request))).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
