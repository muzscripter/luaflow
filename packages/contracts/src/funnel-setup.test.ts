import { describe, expect, it } from 'vitest';
import { EventNameSchema } from './analytics-ingest.js';
import { FunnelDefinitionSchema } from './analytics-query.js';
import {
  applyEditToSource,
  planFunnelSetup,
  selectedEdits,
  setupFunnelDefinition,
  setupRoutes,
  type SetupScript,
} from './funnel-setup-plan.js';
import { FunnelSetupPlanSchema, JOURNEY_STEPS, SetupSignalsSchema } from './funnel-setup.js';
import { isNewerVersion, RELEASES } from './releases.js';

const signals = SetupSignalsSchema.parse({ pluginConnected: true });

const SDK: SetupScript[] = [
  { path: 'ServerScriptService.ShipLua', className: 'ModuleScript', source: 'return {}' },
  {
    path: 'ServerScriptService.ShipLua.Config',
    className: 'ModuleScript',
    source: `local SDK_VERSION = "${RELEASES.sdk}"\nreturn {}`,
  },
  {
    path: 'ServerScriptService.Analytics',
    className: 'Script',
    source:
      'local ShipLua = require(game:GetService("ServerScriptService").ShipLua)\nShipLua.Init({ key = "from-secret" })\n',
  },
];

const GAME: SetupScript[] = [
  ...SDK,
  {
    path: 'ServerScriptService.Combat',
    className: 'Script',
    source: [
      '--!strict',
      'local remotes = game.ReplicatedStorage.Remotes',
      'remotes:WaitForChild("SwingSword").OnServerEvent:Connect(function(player, target)',
      '\tdamage(player, target)',
      'end)',
      'remotes:WaitForChild("ClaimDaily").OnServerEvent:Connect(function(plr)',
      '\tplr.leaderstats.Coins.Value += 50',
      'end)',
    ].join('\n'),
  },
  {
    path: 'ServerScriptService.Shop',
    className: 'Script',
    source: [
      'local MarketplaceService = game:GetService("MarketplaceService")',
      'local function processReceipt(receiptInfo)',
      '\treturn Enum.ProductPurchaseDecision.PurchaseGranted',
      'end',
      'MarketplaceService.ProcessReceipt = processReceipt',
    ].join('\n'),
  },
  {
    path: 'StarterPlayer.StarterPlayerScripts.Client',
    className: 'LocalScript',
    source: 'remote.OnServerEvent:Connect(function(player) end)',
  },
];

describe('funnel setup planner', () => {
  it('proposes the five starter steps with valid event names', () => {
    const plan = FunnelSetupPlanSchema.parse(
      planFunnelSetup({ scripts: GAME, signals, published: true }),
    );
    expect(plan.steps.map((step) => step.event)).toEqual([
      'Journey:Join',
      'Journey:CoreAction',
      'Journey:FirstReward',
      'Journey:FirstPurchase',
      'Journey:D1Return',
    ]);
    for (const step of plan.steps) {
      expect(EventNameSchema.safeParse(step.event).success).toBe(true);
      expect(step.snippet).toContain('TrackFunnelStep');
    }
    expect(plan.sdk.state).toBe('ready');
    expect(plan.sdk.requireExpression).toBe(
      'require(game:GetService("ServerScriptService").ShipLua)',
    );
  });

  it('finds the core action, the reward and ProcessReceipt in server scripts', () => {
    const plan = planFunnelSetup({ scripts: GAME, signals, published: true });
    const step = (key: string) => plan.steps.find((candidate) => candidate.key === key);
    expect(step('core_action')?.placements[0]?.label).toBe('When a player fires SwingSword');
    expect(step('first_reward')?.placements[0]?.label).toBe('When a player fires ClaimDaily');
    expect(step('first_purchase')?.placements[0]?.scriptPath).toBe('ServerScriptService.Shop');
    expect(plan.purchaseFix?.edits.at(-1)?.text).toContain(
      'ShipLua:TrackDeveloperProduct(receiptInfo)',
    );
    expect(plan.warnings.map((warning) => warning.code)).toContain('purchase_untracked');
    // A LocalScript never gets server tracking calls.
    const paths = plan.steps.flatMap((s) => s.placements.map((p) => p.scriptPath));
    expect(paths).not.toContain('StarterPlayer.StarterPlayerScripts.Client');
  });

  it('builds edits that apply cleanly, keep --!strict first and load the SDK once per script', () => {
    const plan = planFunnelSetup({ scripts: GAME, signals, published: true });
    const edits = selectedEdits(plan, []);
    const ids = edits.map((edit) => edit.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id === 'require:ServerScriptService.Combat')).toHaveLength(1);

    let combat = GAME.find((s) => s.path === 'ServerScriptService.Combat')?.source ?? '';
    for (const edit of edits.filter((e) => e.scriptPath === 'ServerScriptService.Combat')) {
      const next = applyEditToSource(combat, edit);
      expect(next).not.toBeNull();
      combat = next ?? combat;
    }
    const lines = combat.split('\n');
    expect(lines[0]).toBe('--!strict');
    expect(lines[1]).toContain('local ShipLua = require(');
    expect(combat).toContain('\tShipLua:TrackFunnelStep(player, "Journey", 2, "CoreAction")');
    expect(combat).toContain('\tShipLua:TrackFunnelStep(plr, "Journey", 3, "FirstReward")');

    let shop = GAME.find((s) => s.path === 'ServerScriptService.Shop')?.source ?? '';
    for (const edit of edits.filter((e) => e.scriptPath === 'ServerScriptService.Shop')) {
      shop = applyEditToSource(shop, edit) ?? shop;
    }
    expect(shop).toContain('ShipLua:TrackDeveloperProduct(receiptInfo)');
    expect(shop).toContain('GetPlayerByUserId(receiptInfo.PlayerId)');
    expect(edits.filter((e) => e.op === 'create_script').map((e) => e.name)).toEqual([
      'shipLuaJoinStep',
      'shipLuaReturnStep',
    ]);
  });

  it('proposes nothing again once its own edits are in the place', () => {
    const plan = planFunnelSetup({ scripts: GAME, signals, published: true });
    const after: SetupScript[] = GAME.map((script) => ({ ...script }));
    for (const edit of selectedEdits(plan, [])) {
      if (edit.op === 'create_script') {
        after.push({
          path: `${edit.parentPath}.${edit.name}`,
          className: 'Script',
          source: edit.text,
        });
        continue;
      }
      const target = after.find((script) => script.path === edit.scriptPath);
      if (target) target.source = applyEditToSource(target.source, edit) ?? target.source;
    }
    const again = planFunnelSetup({ scripts: after, signals, published: true });
    expect(again.steps.filter((step) => !step.alreadyTracked).map((step) => step.key)).toEqual([]);
    expect(selectedEdits(again, [])).toEqual([]);
  });

  it('never creates its own step scripts twice', () => {
    const scripts: SetupScript[] = [
      ...GAME,
      { path: 'ServerScriptService.shipLuaJoinStep', className: 'Script', source: '-- edited' },
    ];
    const plan = planFunnelSetup({ scripts, signals, published: true });
    const join = plan.steps.find((s) => s.key === 'join');
    expect(join?.alreadyTracked).toBe(true);
    expect(selectedEdits(plan, []).some((e) => e.name === 'shipLuaJoinStep')).toBe(false);
  });

  it('respects choices: a disabled step adds nothing and a picked placement wins', () => {
    const plan = planFunnelSetup({ scripts: GAME, signals, published: true });
    const reward = plan.steps.find((s) => s.key === 'first_reward');
    const edits = selectedEdits(
      plan,
      [
        { key: 'd1_return', enabled: false, placementId: null },
        { key: 'core_action', enabled: true, placementId: reward?.placements[0]?.id ?? null },
      ],
      false,
    );
    expect(edits.some((e) => e.name === 'shipLuaReturnStep')).toBe(false);
    expect(edits.some((e) => e.id.startsWith('purchase_fix:'))).toBe(false);
  });

  it('does not duplicate steps the place already sends, and notes other funnels', () => {
    const scripts: SetupScript[] = [
      ...GAME,
      {
        path: 'ServerScriptService.Existing',
        className: 'Script',
        source:
          'ShipLua:TrackFunnelStep(player, "Journey", 1, "Join")\nShipLua:TrackFunnelStep(player, "Tutorial", 1, "Start")\nShipLua:TrackDeveloperProduct(receipt)',
      },
    ];
    const plan = planFunnelSetup({ scripts, signals, published: true });
    const join = plan.steps.find((s) => s.key === 'join');
    expect(join?.alreadyTracked).toBe(true);
    expect(join?.placements).toEqual([]);
    expect(plan.warnings.map((w) => w.code)).toContain('existing_funnel');
    expect(plan.warnings.map((w) => w.code)).not.toContain('purchase_untracked');
  });

  it('reports a missing or outdated SDK, an unpublished place and file sync', () => {
    const missing = planFunnelSetup({
      scripts: GAME.filter((s) => !SDK.includes(s)),
      signals: SetupSignalsSchema.parse({ fileSync: 'rojo' }),
      published: false,
    });
    expect(missing.sdk.state).toBe('missing');
    expect(missing.sdk.requireExpression).toBe(
      'require(game:GetService("ServerScriptService"):WaitForChild("ShipLua"))',
    );
    expect(missing.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['sdk_missing', 'unpublished', 'file_synced']),
    );
    expect(missing.routes[0]).toMatchObject({ route: 'rojo_files', recommended: true });

    const old = planFunnelSetup({ scripts: GAME, signals, published: true, latestSdk: '9.0.0' });
    expect(old.sdk.state).toBe('outdated');
  });

  it('recommends exactly one route, best first', () => {
    for (const input of [
      {},
      { pluginConnected: true },
      { agentConnected: true },
      { fileSync: 'argon' as const, wally: true },
    ]) {
      const routes = setupRoutes(SetupSignalsSchema.parse(input));
      expect(routes.filter((r) => r.recommended)).toHaveLength(1);
      expect(routes[0]?.recommended).toBe(true);
      expect(routes.map((r) => r.route)).toContain('copy_paste');
    }
    expect(setupRoutes(SetupSignalsSchema.parse({}))[0]?.route).toBe('copy_paste');
    expect(setupRoutes(signals)[0]?.route).toBe('studio_plugin');
  });

  it('refuses an edit whose anchor moved or repeats', () => {
    const edit = {
      id: 'x',
      scriptPath: 'A',
      op: 'insert_after' as const,
      anchor: 'local a = 1',
      text: 'print(a)',
      className: null,
      parentPath: null,
      name: null,
      summary: '',
    };
    expect(applyEditToSource('local a = 1\nreturn a', edit)).toBe(
      'local a = 1\nprint(a)\nreturn a',
    );
    expect(applyEditToSource('local b = 1', edit)).toBeNull();
    expect(applyEditToSource('local a = 1\nlocal a = 1', edit)).toBeNull();
  });

  it('turns approved steps into a valid dashboard funnel in journey order', () => {
    const definition = FunnelDefinitionSchema.parse(
      setupFunnelDefinition([{ key: 'first_purchase' }, { key: 'join', label: 'Spawned' }]),
    );
    expect(definition.steps.map((s) => s.name)).toEqual(['Journey:Join', 'Journey:FirstPurchase']);
    expect(definition.steps[0]?.label).toBe('Spawned');
    expect(definition.steps[1]?.label).toBe(JOURNEY_STEPS.first_purchase.label);
    expect(definition.windowHours).toBe(72);
  });

  it('compares versions', () => {
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.2.0')).toBe(false);
    expect(isNewerVersion('0.2', '0.2.1')).toBe(false);
  });
});
