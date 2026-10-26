import { describe, expect, it } from 'vitest';
import { runAudit } from '../engine.js';
import { parseRobloxXml } from '../parse/rbxlx.js';
import { buildPlaceXml, type FixtureScript } from '../testing/place-builder.js';

const ids = (scripts: FixtureScript[]) =>
  [
    ...new Set(
      runAudit(parseRobloxXml(Buffer.from(buildPlaceXml(scripts)), 'rbxlx')).findings.map(
        (f) => f.ruleId,
      ),
    ),
  ].sort();

const server = (source: string, path = 'ServerScriptService.Main'): FixtureScript => ({
  className: 'Script',
  path,
  source,
});
const client = (source: string): FixtureScript => ({
  className: 'LocalScript',
  path: 'StarterPlayer.StarterPlayerScripts.Ui',
  source,
});

const HEAD = `local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local store = DataStoreService:GetDataStore("Data")
`;

describe('player data rules', () => {
  const naive = `${HEAD}
Players.PlayerAdded:Connect(function(player)
\tlocal ok, data = pcall(function() return store:GetAsync(player.UserId) end)
end)
Players.PlayerRemoving:Connect(function(player)
\tpcall(function() store:SetAsync(player.UserId, 1) end)
end)
game:BindToClose(function() end)
`;

  it('flags SetAsync saves and the missing session lock', () => {
    expect(ids([server(naive)])).toEqual([
      'reliability.datastore-setasync-player-data',
      'reliability.no-session-locking',
    ]);
  });

  it('accepts a session lock library anywhere in the project', () => {
    const lib = server(
      'local ProfileStore = require(script.ProfileStore)',
      'ServerScriptService.Lib',
    );
    expect(ids([server(naive), lib])).toEqual(['reliability.datastore-setasync-player-data']);
  });

  it('does not flag SetAsync for non-player keys', () => {
    expect(ids([server(`${HEAD}pcall(function() store:SetAsync("config", 1) end)`)])).toEqual([]);
  });

  it('flags DataStore calls in per-frame and Touched handlers', () => {
    const src = `${HEAD}
RunService.Heartbeat:Connect(function()
\tpcall(function() store:GetAsync("x") end)
end)
local function onTouch(hit)
\tpcall(function() store:IncrementAsync("touches", 1) end)
end
workspace.Pad.Touched:Connect(onTouch)
`;
    expect(ids([server(src)])).toEqual(['performance.datastore-per-frame']);
  });
});

describe('remote abuse rules', () => {
  it('flags a remote that writes to a DataStore with no cooldown', () => {
    const src = `${HEAD}
game.ReplicatedStorage.Save.OnServerEvent:Connect(function(player)
\tpcall(function() store:UpdateAsync("k", function() return 1 end) end)
end)
`;
    expect(ids([server(src)])).toEqual(['security.remote-triggers-datastore']);
    const limited = src.replace(
      '\tpcall',
      '\tif cooldown[player] then return end\n\tcooldown[player] = true\n\tpcall',
    );
    // The cooldown table is keyed by player and never cleared, which is its own finding.
    expect(ids([server(`local cooldown = {}\n${limited}`)])).toEqual([
      'performance.player-table-not-cleared',
    ]);
  });

  it('flags OnServerInvoke assignments too', () => {
    const src = `${HEAD}
game.ReplicatedStorage.Load.OnServerInvoke = function(player)
\tlocal ok, v = pcall(function() return store:GetAsync("k") end)
\treturn v
end
`;
    expect(ids([server(src)])).toEqual(['security.remote-triggers-datastore']);
  });

  it('flags InvokeClient on the server only', () => {
    const src = 'local answer = game.ReplicatedStorage.Ask:InvokeClient(game.Players.A)';
    expect(ids([server(src)])).toEqual(['security.server-invokes-client']);
    expect(ids([client(src)])).toEqual([]);
  });
});

describe('memory and network rules', () => {
  it('flags per-player connections to global signals that are never disconnected', () => {
    const src = `local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
Players.PlayerAdded:Connect(function(player)
\tRunService.Heartbeat:Connect(function()
\t\tprint(player.Name)
\tend)
end)
`;
    expect(ids([server(src)])).toEqual(['performance.connection-leak-per-player']);
    expect(ids([server(`${src}\n-- conn:Disconnect()\nlocal x = y:Disconnect()`)])).toEqual([]);
  });

  it('flags per-player tables that are never cleared, and accepts cleanup', () => {
    const src = `local Players = game:GetService("Players")
local sessions = {}
Players.PlayerAdded:Connect(function(player)
\tsessions[player.UserId] = { joined = os.time() }
end)
`;
    expect(ids([server(src)])).toEqual(['performance.player-table-not-cleared']);
    const fixed = `${src}Players.PlayerRemoving:Connect(function(player)
\tsessions[player.UserId] = nil
end)
`;
    expect(ids([server(fixed)])).toEqual([]);
  });

  it('flags remotes fired every frame or in tight loops, not on slow timers', () => {
    const frame = `local RunService = game:GetService("RunService")
RunService.Heartbeat:Connect(function()
\tgame.ReplicatedStorage.Pos:FireAllClients(workspace.Ball.Position)
end)
`;
    expect(ids([server(frame)])).toEqual(['performance.remote-fired-every-frame']);
    const tight = `while true do
\tgame.ReplicatedStorage.Pos:FireAllClients(1)
\ttask.wait()
end
`;
    expect(ids([server(tight)])).toEqual(['performance.remote-fired-every-frame']);
    expect(ids([server(tight.replace('task.wait()', 'task.wait(0.5)'))])).toEqual([]);
  });
});
