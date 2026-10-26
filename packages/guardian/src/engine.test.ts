import { describe, expect, it } from 'vitest';
import { runAudit } from './engine.js';
import type { Rule } from './findings.js';
import { parseRobloxXml } from './parse/rbxlx.js';
import { buildPlaceXml, type FixtureScript } from './testing/place-builder.js';
import {
  BROKEN_SHOP_EXPECTED_RULES,
  brokenShop,
  GOOD_RECEIPT_HANDLER,
  healthyShop,
} from './testing/fixtures.js';

const audit = (scripts: FixtureScript[], extra = [] as { className: string; path: string }[]) =>
  runAudit(parseRobloxXml(Buffer.from(buildPlaceXml(scripts, extra)), 'rbxlx'));

const ruleIds = (scripts: FixtureScript[]) =>
  [...new Set(audit(scripts).findings.map((f) => f.ruleId))].sort();

const server = (source: string, path = 'ServerScriptService.Main'): FixtureScript => ({
  className: 'Script',
  path,
  source,
});
const client = (source: string, path = 'StarterPlayer.StarterPlayerScripts.Ui'): FixtureScript => ({
  className: 'LocalScript',
  path,
  source,
});

describe('reference fixtures', () => {
  it('finds exactly the known defects in the broken shop', () => {
    expect(ruleIds(brokenShop)).toEqual([...BROKEN_SHOP_EXPECTED_RULES].sort());
  });

  it('finds nothing in the healthy shop', () => {
    const report = audit(healthyShop, [
      { className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.Buy' },
    ]);
    expect(
      report.findings.map((f) => `${f.ruleId} @ ${f.location?.scriptPath}:${f.location?.line}`),
    ).toEqual([]);
    expect(report.ruleErrors).toEqual([]);
  });

  it('builds an inventory of scripts, products, passes, remotes and hosts', () => {
    const report = audit(brokenShop, [
      { className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.AddCoins' },
    ]);
    expect(report.inventory.scripts).toMatchObject({ total: 6, server: 5, client: 1, modules: 0 });
    expect(report.inventory.monetization.developerProductIds).toEqual(['1180042']);
    expect(report.inventory.monetization.gamePassIds).toEqual(['99887766']);
    expect(report.inventory.remotes).toEqual([
      { name: 'AddCoins', className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.AddCoins' },
    ]);
    expect(report.inventory.externalHosts).toEqual(['discord.com', 'evil.example.com']);
    expect(report.summary.highestSeverity).toBe('critical');
    expect(report.summary.total).toBe(report.findings.length);
  });

  it('sorts by severity and gives stable fingerprints', () => {
    const first = audit(brokenShop);
    const severities = first.findings.map((f) => f.severity);
    const order = ['critical', 'high', 'medium', 'low', 'info'];
    expect([...severities].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(severities);
    // Adding lines above a finding changes its line number but not its fingerprint.
    const shifted = brokenShop.map((s) =>
      s.path === 'Workspace.FreeModelCar.Handler' ? { ...s, source: `-- note\n\n${s.source}` } : s,
    );
    const a = first.findings.find((f) => f.ruleId === 'security.require-by-asset-id');
    const b = audit(shifted).findings.find((f) => f.ruleId === 'security.require-by-asset-id');
    expect(b?.location?.line).toBe((a?.location?.line ?? 0) + 2);
    expect(b?.fingerprint).toBe(a?.fingerprint);
  });

  it('masks secrets in snippets', () => {
    const finding = audit(brokenShop).findings.find(
      (f) => f.ruleId === 'security.hardcoded-secret',
    );
    const text = finding?.snippet?.lines.join('\n') ?? '';
    expect(text).toContain('discord.com/api/webhooks/123456789012345678/••••••');
    expect(text).not.toContain('abcdefghijklmnop');
  });

  it('keeps going when a rule throws, and reports the failure', () => {
    const broken: Rule = {
      id: 'test.broken',
      version: 1,
      category: 'quality',
      title: 'Broken',
      description: 'Always throws',
      run: () => {
        throw new Error('boom');
      },
    };
    const report = runAudit(parseRobloxXml(Buffer.from(buildPlaceXml(brokenShop)), 'rbxlx'), [
      broken,
    ]);
    expect(report.ruleErrors).toEqual([{ ruleId: 'test.broken', message: 'boom' }]);
  });
});

describe('monetization rules', () => {
  const prompt = client(
    'game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 111222)',
  );

  it('does not require a handler when no developer products are prompted', () => {
    expect(ruleIds([server('print("no shop")')])).toEqual([]);
  });

  it('treats a handler in a disabled script as missing', () => {
    const report = audit([prompt, { ...server(GOOD_RECEIPT_HANDLER), disabled: true }]);
    const missing = report.findings.find(
      (f) => f.ruleId === 'monetization.process-receipt.missing',
    );
    expect(missing?.message).toMatch(/disabled/);
  });

  it('flags multiple handlers, client handlers and handlers without PurchaseGranted', () => {
    expect(
      ruleIds([
        prompt,
        server(GOOD_RECEIPT_HANDLER, 'ServerScriptService.A'),
        server(GOOD_RECEIPT_HANDLER, 'ServerScriptService.B'),
      ]),
    ).toEqual(['monetization.process-receipt.multiple']);
    expect(ruleIds([client('MarketplaceService.ProcessReceipt = function(r) end')])).toContain(
      'monetization.process-receipt.client',
    );
    expect(
      ruleIds([
        server(
          'MarketplaceService.ProcessReceipt = function(receipt)\n\tprint(receipt.PurchaseId)\nend',
        ),
      ]),
    ).toEqual(['monetization.process-receipt.never-granted']);
  });

  it('flags handlers without a retry path or PurchaseId tracking', () => {
    const naive = `local function onReceipt(info)
\tlocal p = game.Players:GetPlayerByUserId(info.PlayerId)
\tp.leaderstats.Coins.Value += 10
\treturn Enum.ProductPurchaseDecision.PurchaseGranted
end
game:GetService("MarketplaceService").ProcessReceipt = onReceipt`;
    expect(ruleIds([server(naive)])).toEqual([
      'monetization.process-receipt.no-retry-path',
      'monetization.process-receipt.not-idempotent',
    ]);
  });

  it('accepts server-side game pass checks', () => {
    expect(
      ruleIds([
        client('if MPS:UserOwnsGamePassAsync(p.UserId, 1) then end'),
        server('if MPS:UserOwnsGamePassAsync(p.UserId, 1) then end'),
      ]),
    ).toEqual([]);
  });
});

describe('security rules', () => {
  it('ignores dangerous names inside comments and strings', () => {
    expect(
      ruleIds([server('-- loadstring(x) require(123)\nprint("getfenv() require(1)")')]),
    ).toEqual([]);
  });

  it('does not flag require of instances or field calls named loadstring', () => {
    expect(
      ruleIds([server('local m = require(script.Parent.Module)\nlocal x = lib.loadstring("a")')]),
    ).toEqual([]);
  });

  it('rates client loadstring lower than server loadstring', () => {
    const [c] = audit([client('loadstring("print(1)")()')]).findings;
    const [s] = audit([server('loadstring("print(1)")()')]).findings;
    expect(c?.severity).toBe('low');
    expect(s?.severity).toBe('high');
  });

  it('detects obfuscation from multiple signals', () => {
    const escapes = Array.from({ length: 200 }, (_, i) => `\\${100 + (i % 20)}`).join('');
    const finding = audit([
      server(`local a = "${escapes}"\nlocal IlIlIlIl = ${'x'.repeat(3100)}`),
    ]).findings.find((f) => f.ruleId === 'security.obfuscated-source');
    expect(finding).toMatchObject({ severity: 'high', confidence: 'high' });
  });

  it('flags secrets in client code as critical', () => {
    const [finding] = audit([client('local k = "sk-abcdefghijklmnopqrstuvwxyz123456"')]).findings;
    expect(finding).toMatchObject({ ruleId: 'security.hardcoded-secret', severity: 'critical' });
  });

  it('flags remote handlers that write client values, including RemoteFunctions', () => {
    expect(
      ruleIds([
        server('Remote.OnServerInvoke = function(player, gems)\n\tplayer.Gems.Value = gems\nend'),
      ]),
    ).toEqual(['security.remote-trusts-client-value']);
    expect(
      ruleIds([
        server(
          'Remote.OnServerEvent:Connect(function(player, id)\n\tplayer.Gems.Value -= Prices[id]\nend)',
        ),
      ]),
    ).toEqual([]);
  });
});

describe('reliability and quality rules', () => {
  it('accepts DataStore calls inside pcall and HttpService:GetAsync without pcall', () => {
    expect(
      ruleIds([
        server(
          'local DataStoreService = game:GetService("DataStoreService")\nlocal s = DataStoreService:GetDataStore("x")\nlocal ok, v = pcall(function() return s:GetAsync("k") end)',
        ),
        server(
          'local HttpService = game:GetService("HttpService")\nHttpService:GetAsync("https://example.com")',
          'ServerScriptService.Http',
        ),
      ]),
    ).toEqual([]);
  });

  it('does not flag loops that yield, break or call unknown functions', () => {
    expect(
      ruleIds([
        server('while true do\n\ttask.wait()\nend'),
        server('while true do\n\tif done then break end\nend', 'ServerScriptService.B'),
        server('while true do\n\tstep()\nend', 'ServerScriptService.C'),
        server('while true do\n\tRunService.Heartbeat:Wait()\nend', 'ServerScriptService.D'),
      ]),
    ).toEqual([]);
  });

  it('respects locally defined wait functions', () => {
    expect(ruleIds([server('local function wait(t) task.wait(t) end\nwait(1)')])).toEqual([]);
    expect(ruleIds([server('spawn(function() end)')])).toEqual([
      'quality.deprecated-scheduler-globals',
    ]);
  });
});

describe('committed fixture files', () => {
  it('match the fixture definitions and audit as expected', async () => {
    const { readFileSync } = await import('node:fs');
    const broken = readFileSync(new URL('../fixtures/broken-shop.rbxlx', import.meta.url));
    const healthy = readFileSync(new URL('../fixtures/healthy-shop.rbxlx', import.meta.url));
    const brokenIds = new Set(
      runAudit(parseRobloxXml(broken, 'rbxlx')).findings.map((f) => f.ruleId),
    );
    expect([...brokenIds].sort()).toEqual([...BROKEN_SHOP_EXPECTED_RULES].sort());
    expect(runAudit(parseRobloxXml(healthy, 'rbxlx')).findings).toEqual([]);
  });
});
