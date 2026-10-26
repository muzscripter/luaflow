import { describe, expect, it } from 'vitest';
import { UnsupportedProjectError } from '../model.js';
import { buildPlaceXml } from '../testing/place-builder.js';
import { normalizeUploadPath, parseLuauFiles } from './luau-files.js';
import { parseRobloxXml } from './rbxlx.js';

describe('parseRobloxXml', () => {
  const xml = buildPlaceXml(
    [
      { className: 'Script', path: 'ServerScriptService.Shop', source: 'print("a < b && c")' },
      { className: 'LocalScript', path: 'StarterPlayer.StarterPlayerScripts.Ui', source: 'x = 1' },
      { className: 'ModuleScript', path: 'ServerStorage.Lib.Util', source: 'return {}' },
      { className: 'ModuleScript', path: 'ReplicatedStorage.Shared', source: 'return {}' },
      { className: 'Script', path: 'Workspace.ClientRun', source: '', runContext: 2 },
      { className: 'Script', path: 'Workspace.Old', source: '-- off', disabled: true },
      { className: 'Script', path: 'ServerScriptService.Tricky', source: 'local s = "]]>"' },
    ],
    [{ className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.Buy' }],
  );

  it('reads scripts with paths, sides and source', () => {
    const project = parseRobloxXml(Buffer.from(xml), 'rbxlx');
    const byPath = Object.fromEntries(project.scripts.map((s) => [s.path, s]));
    expect(byPath['ServerScriptService.Shop']).toMatchObject({
      className: 'Script',
      side: 'server',
      source: 'print("a < b && c")',
      disabled: false,
    });
    expect(byPath['StarterPlayer.StarterPlayerScripts.Ui']?.side).toBe('client');
    expect(byPath['ServerStorage.Lib.Util']?.side).toBe('server');
    expect(byPath['ReplicatedStorage.Shared']?.side).toBe('shared');
    expect(byPath['Workspace.ClientRun']?.side).toBe('client');
    expect(byPath['Workspace.Old']?.disabled).toBe(true);
    expect(byPath['ServerScriptService.Tricky']?.source).toBe('local s = "]]>"');
    expect(project.instances.find((i) => i.className === 'RemoteEvent')?.path).toBe(
      'ReplicatedStorage.Remotes.Buy',
    );
  });

  it('rejects binary place files with export instructions', () => {
    const binary = Buffer.concat([Buffer.from('<roblox!'), Buffer.from([0x89, 0xff, 0x0d, 0x0a])]);
    expect(() => parseRobloxXml(binary, 'rbxlx')).toThrow(/XML format/);
  });

  it('rejects DTDs, non-Roblox XML and empty files', () => {
    const dtd =
      '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><roblox><Item class="Script"></Item></roblox>';
    expect(() => parseRobloxXml(Buffer.from(dtd), 'rbxlx')).toThrow(UnsupportedProjectError);
    expect(() => parseRobloxXml(Buffer.from('<html></html>'), 'rbxlx')).toThrow(
      /does not look like/,
    );
    expect(() => parseRobloxXml(Buffer.from('<roblox version="4"></roblox>'), 'rbxlx')).toThrow(
      /any instances/,
    );
  });

  it('handles deeply nested instances and rejects absurd nesting', () => {
    const nest = (depth: number) => {
      const open = Array.from(
        { length: depth },
        (_, i) =>
          `<Item class="Folder"><Properties><string name="Name">f${i}</string></Properties>`,
      ).join('');
      return Buffer.from(`<roblox version="4">${open}${'</Item>'.repeat(depth)}</roblox>`);
    };
    expect(parseRobloxXml(nest(400), 'rbxmx').instances).toHaveLength(400);
    expect(() => parseRobloxXml(nest(2000), 'rbxmx')).toThrow(UnsupportedProjectError);
  });
});

describe('parseLuauFiles', () => {
  it('maps the default Rojo layout and script suffixes', () => {
    const project = parseLuauFiles([
      { path: 'src/server/Shop.server.luau', content: 'print(1)' },
      { path: 'src/client/Hud.client.lua', content: 'print(2)' },
      { path: 'src/shared/Config.luau', content: 'return {}' },
      { path: 'src/server/Data/init.luau', content: 'return {}' },
      { path: 'README.md', content: '# not code' },
    ]);
    const byPath = Object.fromEntries(project.scripts.map((s) => [s.path, s]));
    expect(byPath['ServerScriptService.Shop']).toMatchObject({
      className: 'Script',
      side: 'server',
    });
    expect(byPath['StarterPlayer.StarterPlayerScripts.Hud']).toMatchObject({
      className: 'LocalScript',
      side: 'client',
    });
    expect(byPath['ReplicatedStorage.Shared.Config']).toMatchObject({
      className: 'ModuleScript',
      side: 'shared',
    });
    expect(byPath['ServerScriptService.Data']).toMatchObject({
      className: 'ModuleScript',
      side: 'server',
    });
    expect(project.scripts).toHaveLength(4);
  });

  it('uses default.project.json mappings when present', () => {
    const project = parseLuauFiles([
      {
        path: 'game/default.project.json',
        content: JSON.stringify({
          name: 'x',
          tree: { $className: 'DataModel', ServerScriptService: { Core: { $path: 'code/core' } } },
        }),
      },
      { path: 'game/code/core/Receipts.server.luau', content: 'print(1)' },
    ]);
    expect(project.scripts[0]?.path).toBe('ServerScriptService.Core.Receipts');
  });

  it('skips unsafe paths and rejects uploads without sources', () => {
    expect(normalizeUploadPath('../etc/passwd')).toBeNull();
    expect(normalizeUploadPath('a//b.lua')).toBeNull();
    expect(normalizeUploadPath('.\\src\\x.lua')).toBe('src/x.lua');
    const project = parseLuauFiles([
      { path: '../evil.server.lua', content: 'x' },
      { path: 'src/server/ok.server.lua', content: 'y' },
    ]);
    expect(project.scripts).toHaveLength(1);
    expect(project.warnings[0]).toMatch(/invalid path/);
    expect(() => parseLuauFiles([{ path: 'notes.txt', content: '' }])).toThrow(/\.luau/);
  });
});
