import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  RELEASES,
  SetupSignalsSchema,
  applyEditToSource,
  planFunnelSetup,
  selectedEdits,
} from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import type { CliConfig } from './config.js';
import { applyEdit, lineDiff, touchesRobux } from './edits.js';
import { detectProject, fileForNewScript, loadProject, serverScripts } from './project-files.js';
import { editsAsChanges, patchFiles, selectEdits, writePatches, type Plan } from './setup-tools.js';
import { liveImpact, parseChange } from './studio-tools.js';

function rojoProject() {
  const root = mkdtempSync(join(tmpdir(), 'shiplua-project-'));
  writeFileSync(
    join(root, 'default.project.json'),
    JSON.stringify({
      name: 'Sword',
      tree: {
        $className: 'DataModel',
        ServerScriptService: { $path: 'src/server' },
        StarterPlayer: { StarterPlayerScripts: { $path: 'src/client' } },
      },
    }),
  );
  mkdirSync(join(root, 'src', 'server', 'Shop'), { recursive: true });
  mkdirSync(join(root, 'src', 'client'), { recursive: true });
  mkdirSync(join(root, 'src', 'server', 'Packages'), { recursive: true });
  writeFileSync(
    join(root, 'src', 'server', 'Combat.server.luau'),
    'remotes.SwingSword.OnServerEvent:Connect(function(player)\n\tdamage(player)\nend)\n',
  );
  writeFileSync(
    join(root, 'src', 'server', 'Shop', 'init.server.luau'),
    'local MarketplaceService = game:GetService("MarketplaceService")\nMarketplaceService.ProcessReceipt = function(receiptInfo)\n\treturn Enum.ProductPurchaseDecision.PurchaseGranted\nend\n',
  );
  writeFileSync(join(root, 'src', 'server', 'Shop', 'Prices.luau'), 'return {}');
  writeFileSync(join(root, 'src', 'server', 'Packages', 'Big.luau'), 'return {}');
  writeFileSync(join(root, 'src', 'client', 'Hud.client.luau'), 'print("hud")');
  return root;
}

const config = (home: string): CliConfig => ({
  site: 'https://shiplua.com',
  token: null,
  tokenSource: null,
  projectId: null,
  bridgePort: 47615,
  anthropicKey: null,
  aiCli: null,
  model: 'claude-opus-5-5',
  home,
});

describe('Rojo project files', () => {
  it('maps files to Studio paths, skipping packages and client scripts for planning', () => {
    const root = rojoProject();
    const signals = detectProject(root);
    expect(signals).toMatchObject({ fileSync: 'rojo', wally: false });
    const project = loadProject(root, signals.projectFile ?? '');
    expect(project.scripts.map((s) => `${s.className} ${s.path}`).sort()).toEqual([
      'LocalScript StarterPlayer.StarterPlayerScripts.Hud',
      'ModuleScript ServerScriptService.Shop.Prices',
      'Script ServerScriptService.Combat',
      'Script ServerScriptService.Shop',
    ]);
    expect(
      serverScripts(project)
        .map((s) => s.path)
        .sort(),
    ).toEqual([
      'ServerScriptService.Combat',
      'ServerScriptService.Shop',
      'ServerScriptService.Shop.Prices',
    ]);
    expect(fileForNewScript(project, 'ServerScriptService', 'shipLuaJoinStep', 'Script')).toBe(
      join(root, 'src', 'server', 'shipLuaJoinStep.server.luau'),
    );
    expect(fileForNewScript(project, 'Workspace', 'X', 'Script')).toBeNull();
  });

  it('applies the approved funnel edits to files with a backup, all or nothing', () => {
    const root = rojoProject();
    const project = loadProject(root, join(root, 'default.project.json'));
    const plan = planFunnelSetup({
      scripts: serverScripts(project),
      signals: SetupSignalsSchema.parse({ fileSync: 'rojo' }),
      published: true,
    }) as unknown as Plan;
    const edits = selectEdits(plan, [{ key: 'd1_return', enabled: false }]);
    const patches = patchFiles(project, edits);
    const home = mkdtempSync(join(tmpdir(), 'shiplua-home-'));
    const backup = writePatches(config(home), patches);

    const combat = readFileSync(join(root, 'src', 'server', 'Combat.server.luau'), 'utf8');
    expect(combat).toContain('ShipLua:TrackFunnelStep(player, "Journey", 2, "CoreAction")');
    expect(combat.split('\n')[0]).toContain('local ShipLua = require(');
    const shop = readFileSync(join(root, 'src', 'server', 'Shop', 'init.server.luau'), 'utf8');
    expect(shop).toContain('ShipLua:TrackDeveloperProduct(receiptInfo)');
    expect(existsSync(join(root, 'src', 'server', 'shipLuaJoinStep.server.luau'))).toBe(true);
    expect(existsSync(join(root, 'src', 'server', 'shipLuaReturnStep.server.luau'))).toBe(false);
    expect(existsSync(join(backup, 'manifest.json'))).toBe(true);

    // Planning again on the patched files: the anchors still fit once, the join file exists.
    expect(() => patchFiles(loadProject(root, join(root, 'default.project.json')), edits)).toThrow(
      'already exists',
    );
  });

  it('stops before writing anything when a file changed since the plan', () => {
    const root = rojoProject();
    const project = loadProject(root, join(root, 'default.project.json'));
    const plan = planFunnelSetup({
      scripts: serverScripts(project),
      signals: SetupSignalsSchema.parse({ fileSync: 'rojo' }),
      published: true,
    }) as unknown as Plan;
    writeFileSync(join(root, 'src', 'server', 'Combat.server.luau'), 'print("rewritten")');
    expect(() => patchFiles(project, selectEdits(plan, []))).toThrow('changed since the plan');
  });
});

describe('funnel edits', () => {
  const scripts = [
    {
      path: 'ServerScriptService.Mine',
      className: 'Script' as const,
      source:
        '--!strict\nremotes.MineRock.OnServerEvent:Connect(function(player)\n\tmine(player)\nend)',
    },
  ];
  const plan = planFunnelSetup({
    scripts,
    signals: SetupSignalsSchema.parse({ pluginConnected: true }),
    published: true,
  });

  it('selects the same edits as shipLua and applies them the same way', () => {
    const choices = [{ key: 'join' as const, enabled: false, placementId: null }];
    const ours = selectEdits(plan, choices);
    expect(ours).toEqual(selectedEdits(plan, choices));
    for (const edit of ours) {
      expect(applyEdit(scripts[0]?.source ?? '', edit)).toBe(
        applyEditToSource(scripts[0]?.source ?? '', edit),
      );
    }
  });

  it('turns edits into Studio changes the plugin understands', () => {
    const changes = editsAsChanges(selectEdits(plan, []));
    expect(changes.map((change) => change.op)).toEqual([
      'create_script',
      'insert_after',
      'insert_after',
      'create_script',
    ]);
    changes.forEach((change, index) => expect(parseChange(change, index)).toEqual(change));
  });

  it('shows a short diff and flags purchase code', () => {
    expect(lineDiff('a\nb\nc', 'a\nb\nx\nc')).toBe('  a\n  b\n+ x\n  c');
    expect(touchesRobux('MarketplaceService:PromptProductPurchase(player, 1)')).toBe(true);
    expect(touchesRobux('print(1)')).toBe(false);
    expect(
      liveImpact([
        { op: 'edit_script', path: 'A', find: 'price = 10', replace: 'MarketplaceService' },
      ]),
    ).toBe(true);
    expect(() =>
      parseChange(
        { op: 'create_instance', parentPath: 'Workspace', name: 'X', className: 'Script' },
        0,
      ),
    ).toThrow('create_script');
    expect(() =>
      parseChange({ op: 'set_property', path: 'A', property: 'Source', value: 'x' }, 0),
    ).toThrow();
  });
});

describe('versions', () => {
  it('match package.json and what shipLua reports as latest', async () => {
    const read = (path: string) =>
      (JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as { version: string })
        .version;
    const { CLI_VERSION } = await import('./version.js');
    expect(CLI_VERSION).toBe(read('../package.json'));
    expect(RELEASES.cli).toBe(CLI_VERSION);
    expect(RELEASES.studioPlugin).toBe(read('../../studio-plugin/package.json'));
    expect(RELEASES.sdk).toBe(read('../../roblox-sdk/package.json'));
  });
});
