import { describe, expect, it } from 'vitest';
import { runAudit } from './engine.js';
import { parseRobloxXml } from './parse/rbxlx.js';
import { buildPlaceXml, type FixtureScript } from './testing/place-builder.js';

const signals = (scripts: FixtureScript[]) =>
  runAudit(parseRobloxXml(Buffer.from(buildPlaceXml(scripts, [])), 'rbxlx')).inventory.playbook;

const server = (source: string, path = 'ServerScriptService.Main'): FixtureScript => ({
  className: 'Script',
  path,
  source,
});

describe('playbook signals', () => {
  it('finds selling, random rewards and saved progression, with where', () => {
    const found = signals([
      server(
        `local MarketplaceService = game:GetService("MarketplaceService")
local function buy(player) MarketplaceService:PromptGamePassPurchase(player, 123) end`,
        'ServerScriptService.Shop',
      ),
      server(
        `local RARITY = { Common = 70, Rare = 25, Legendary = 5 }
local function hatch(player) local roll = math.random(1, 100) return roll end`,
        'ServerScriptService.Eggs',
      ),
      server(
        `local store = game:GetService("DataStoreService"):GetDataStore("Players")
local data = { Rebirths = 0, Coins = 0 }`,
        'ServerScriptService.Data',
      ),
    ]);
    expect(found.map((signal) => signal.itemId).sort()).toEqual([
      'long-progression',
      'random-items',
      'sells-items',
    ]);
    expect(found.find((s) => s.itemId === 'sells-items')?.evidence).toBe(
      'Calls PromptGamePassPurchase in ServerScriptService.Shop line 2',
    );
    expect(found.find((s) => s.itemId === 'random-items')?.evidence).toContain(
      'ServerScriptService.Eggs',
    );
  });

  it('never answers from code that is missing, or from words in comments', () => {
    expect(
      signals([
        server(`-- TODO: eggs and rebirths, math.random later
local x = 1`),
        server(`local level = 3 print(level)`),
      ]),
    ).toEqual([]);
  });
});
