import { makeFinding, type AnalyzedScript, type Finding, type Rule } from '../findings.js';
import {
  findBlockEnd,
  findCalls,
  functionAt,
  isKeyword,
  isName,
  isSymbol,
  type FunctionSpan,
} from '../luau/analysis.js';
import type { Token } from '../luau/lexer.js';
import { resolveLocalFunction } from './receipts.js';

/**
 * Rules for player data, memory growth and network traffic. These are the problems that show up
 * as lost progress, server memory that only goes up, and high "packet receive" numbers in the
 * Studio network profiler.
 */

const DATASTORE_METHODS = ['GetAsync', 'SetAsync', 'UpdateAsync', 'IncrementAsync', 'RemoveAsync'];
const PER_FRAME_SIGNALS = new Set([
  'Heartbeat',
  'Stepped',
  'RenderStepped',
  'PreSimulation',
  'PostSimulation',
  'PreRender',
  'PreAnimation',
]);
const FIRE_METHODS = ['FireAllClients', 'FireClient', 'FireServer'];
/** Libraries and services that give player data a session lock. */
const SESSION_LOCK_MARKERS = new Set([
  'ProfileService',
  'ProfileStore',
  'DataStore2',
  'MemoryStoreService',
  'Lapis',
  'DocumentService',
  'Suphi',
]);
const SESSION_LOCK_NAME = /session_?lock|lockedby|activesession|sessionjob/i;
const RATE_LIMIT_NAME = /cooldown|debounce|ratelimit|throttle|lastrequest|lastcall|lastused/i;
const CLEANUP_NAME = /^(Maid|Trove|Janitor|Destroying)$/;

interface Handler {
  event: string;
  /** Index of the event name token. */
  at: number;
  span: FunctionSpan;
}

function usesDataStores(script: AnalyzedScript): boolean {
  return script.tokens.some(
    (t) => t.kind === 'name' && (t.value === 'DataStoreService' || t.value === 'GetDataStore'),
  );
}

function dataStoreCalls(script: AnalyzedScript, methods = DATASTORE_METHODS) {
  if (!usesDataStores(script)) {
    return [];
  }
  return methods
    .flatMap((method) =>
      findCalls(script.tokens, method)
        .filter((call) => call.style === 'method' && call.receiver !== 'HttpService')
        .map((call) => ({ call, method })),
    )
    .sort((a, b) => a.call.index - b.call.index);
}

/**
 * Functions connected to the named signals: `X.Event:Connect(function ... end)`,
 * `X.Event:Connect(localFn)`, and `X.OnServerInvoke = function ... end`.
 */
function handlersFor(script: AnalyzedScript, events: ReadonlySet<string>): Handler[] {
  const { tokens } = script;
  const handlers: Handler[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token?.kind !== 'name' || !events.has(token.value)) {
      continue;
    }
    let argument: number | null = null;
    if (
      isSymbol(tokens[i + 1], ':') &&
      (isName(tokens[i + 2], 'Connect') ||
        isName(tokens[i + 2], 'Once') ||
        isName(tokens[i + 2], 'ConnectParallel')) &&
      isSymbol(tokens[i + 3], '(')
    ) {
      argument = i + 4;
    } else if (isSymbol(tokens[i + 1], '=') && isSymbol(tokens[i - 1], '.')) {
      argument = i + 2;
    }
    if (argument === null) {
      continue;
    }
    const arg = tokens[argument];
    const span = isKeyword(arg, 'function')
      ? functionAt(tokens, argument)
      : arg?.kind === 'name'
        ? resolveLocalFunction(script, arg.value)
        : null;
    if (span) {
      handlers.push({ event: token.value, at: i, span });
    }
  }
  return handlers;
}

function within(handlers: readonly Handler[], index: number): Handler | undefined {
  return handlers.find((h) => index > h.span.start && index < h.span.end);
}

function mentions(tokens: readonly Token[], from: number, to: number, test: RegExp): boolean {
  for (let i = from; i <= to; i++) {
    const t = tokens[i];
    if (t?.kind === 'name' && test.test(t.value)) {
      return true;
    }
  }
  return false;
}

function line(token: Token | undefined): string {
  return String(token?.line ?? 0);
}

export const setAsyncForPlayerData: Rule = {
  id: 'reliability.datastore-setasync-player-data',
  version: 1,
  category: 'reliability',
  title: 'Player data saved with SetAsync',
  description:
    'SetAsync overwrites whatever is stored. UpdateAsync lets the save check the stored value first.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side !== 'client')) {
      const { tokens } = script;
      for (const { call } of dataStoreCalls(script, ['SetAsync'])) {
        const args = tokens.slice(call.openParen + 1, call.closeParen);
        if (!args.some((t) => isName(t, 'UserId'))) {
          continue;
        }
        findings.push(
          makeFinding(this, {
            severity: 'medium',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} saves player data with SetAsync, keyed by UserId.`,
            impact:
              'SetAsync replaces the stored value without reading it. If a player joins another server before this one finishes saving, or a load failed and the server holds default data, the save wipes their real progress.',
            key: line(tokens[call.index]),
            at: { script, token: tokens[call.index] },
            recommendation: {
              summary: 'Save with UpdateAsync and refuse to overwrite newer data.',
              steps: [
                'Replace SetAsync with UpdateAsync.',
                'Store a version or session id with the data and return nil from the transform when the stored copy is newer or owned by another server.',
                'Never save if the load for this player failed.',
              ],
              example: `store:UpdateAsync(key, function(old)
\tif old and old.version > data.version then
\t\treturn nil -- keep the newer copy
\tend
\tdata.version += 1
\treturn data
end)`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const missingSessionLock: Rule = {
  id: 'reliability.no-session-locking',
  version: 1,
  category: 'reliability',
  title: 'Player data has no session lock',
  description:
    'Loads on join and saves on leave with no lock, so two servers can hold the same player at once.',
  run({ scripts }) {
    const projectHasLock = scripts.some((s) =>
      s.tokens.some(
        (t) =>
          (t.kind === 'name' &&
            (SESSION_LOCK_MARKERS.has(t.value) || SESSION_LOCK_NAME.test(t.value))) ||
          (t.kind === 'string' && SESSION_LOCK_NAME.test(t.value)),
      ),
    );
    if (projectHasLock) {
      return [];
    }
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side !== 'client')) {
      const calls = dataStoreCalls(script);
      const load = calls.find((c) => c.method === 'GetAsync' || c.method === 'UpdateAsync');
      const saves = calls.some((c) => c.method === 'SetAsync' || c.method === 'UpdateAsync');
      const joins = handlersFor(script, new Set(['PlayerAdded'])).length > 0;
      const leaves = handlersFor(script, new Set(['PlayerRemoving'])).length > 0;
      if (!load || !saves || !joins || !leaves) {
        continue;
      }
      findings.push(
        makeFinding(this, {
          severity: 'high',
          confidence: 'medium',
          title: this.title,
          message: `${script.script.path} loads player data on join and saves on leave, and nothing in the project locks a player's data to one server.`,
          impact:
            'When a player teleports or rejoins quickly, the new server can load before the old one has saved. Both then save, and the older copy wins. This is the most common cause of lost items, duplicated items and rollback reports.',
          key: 'session',
          at: { script, token: script.tokens[load.call.index] },
          recommendation: {
            summary: 'Use a library with session locking, or add a lock yourself.',
            steps: [
              'Use ProfileStore (or ProfileService), which locks each profile to one server and releases it on leave.',
              'If you keep your own code, store the owning JobId and a timestamp in the data, claim it with UpdateAsync on join, and refuse to load while another live server owns it.',
              'Release the lock in the final save on PlayerRemoving and in BindToClose.',
            ],
          },
        }),
      );
    }
    return findings;
  },
};

export const dataStorePerFrame: Rule = {
  id: 'performance.datastore-per-frame',
  version: 1,
  category: 'performance',
  title: 'DataStore called every frame or on touch',
  description:
    'DataStore requests inside Heartbeat, Stepped or Touched handlers hit the request limit.',
  run({ scripts }) {
    const findings: Finding[] = [];
    const events = new Set([...PER_FRAME_SIGNALS, 'Touched']);
    for (const script of scripts.filter((s) => !s.script.disabled)) {
      const handlers = handlersFor(script, events);
      if (handlers.length === 0) {
        continue;
      }
      for (const { call, method } of dataStoreCalls(script)) {
        const handler = within(handlers, call.index);
        if (!handler) {
          continue;
        }
        const token = script.tokens[call.index];
        findings.push(
          makeFinding(this, {
            severity: 'high',
            confidence: 'high',
            title: this.title,
            message: `${script.script.path} calls ${method} inside a ${handler.event} handler.`,
            impact:
              handler.event === 'Touched'
                ? 'Touched fires many times per contact. Each one spends a DataStore request, the server hits its per-minute budget, and real saves start failing or queueing.'
                : `${handler.event} runs every frame, about 60 times a second. DataStore requests are budgeted per minute, so this exhausts the budget within seconds and real saves fail.`,
            key: line(token),
            at: { script, token },
            recommendation: {
              summary: 'Keep data in memory and save on a timer or when the player leaves.',
              steps: [
                'Read and change a table held in memory during play.',
                'Save on PlayerRemoving, in BindToClose and on a slow autosave (every few minutes).',
                'Debounce Touched handlers so each contact counts once.',
              ],
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const remoteTriggersDataStore: Rule = {
  id: 'security.remote-triggers-datastore',
  version: 1,
  category: 'security',
  title: 'Remote can spam DataStore requests',
  description:
    'A client can fire this remote as often as it likes, and each call makes a DataStore request.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side !== 'client')) {
      const handlers = handlersFor(script, new Set(['OnServerEvent', 'OnServerInvoke']));
      const seen = new Set<Handler>();
      for (const { call, method } of dataStoreCalls(script)) {
        const handler = within(handlers, call.index);
        if (!handler || seen.has(handler)) {
          continue;
        }
        const { tokens } = script;
        const limited =
          mentions(tokens, handler.span.start, handler.span.end, RATE_LIMIT_NAME) ||
          ['clock', 'tick'].some((name) =>
            findCalls(tokens, name).some(
              (c) => c.index > handler.span.start && c.index < handler.span.end,
            ),
          );
        if (limited) {
          continue;
        }
        seen.add(handler);
        const token = tokens[handler.at];
        findings.push(
          makeFinding(this, {
            severity: 'high',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} calls ${method} from an ${handler.event} handler with no cooldown.`,
            impact:
              'Exploiters can fire remotes in a loop. Every call here spends one of the server’s DataStore requests, so one player can stall saving for the whole server and cause data loss for everyone in it.',
            key: line(token),
            at: { script, token },
            recommendation: {
              summary: 'Rate limit the remote per player and avoid DataStore calls in it.',
              steps: [
                'Keep a per-player timestamp and ignore requests that arrive too soon.',
                'Change the in-memory copy of the data and let the normal save loop write it.',
              ],
              example: `local last = {}
remote.OnServerEvent:Connect(function(player, ...)
\tlocal now = os.clock()
\tif last[player] and now - last[player] < 1 then return end
\tlast[player] = now
\t-- change the in-memory data here
end)
Players.PlayerRemoving:Connect(function(player) last[player] = nil end)`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const serverInvokesClient: Rule = {
  id: 'security.server-invokes-client',
  version: 1,
  category: 'security',
  title: 'Server waits on InvokeClient',
  description: 'InvokeClient yields until the client answers, and the client controls the answer.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side === 'server')) {
      for (const call of findCalls(script.tokens, 'InvokeClient')) {
        if (call.style !== 'method') {
          continue;
        }
        const token = script.tokens[call.index];
        findings.push(
          makeFinding(this, {
            severity: 'high',
            confidence: 'high',
            title: this.title,
            message: `${script.script.path} calls RemoteFunction:InvokeClient.`,
            impact:
              'If the client never returns, errors or leaves, the server thread hangs or throws. An exploiter can do this on purpose to freeze the code that called it, and can return any value they like.',
            key: line(token),
            at: { script, token },
            recommendation: {
              summary: 'Use RemoteEvents both ways instead of asking the client to answer.',
              steps: [
                'Fire a RemoteEvent to the client, and have the client fire another one back.',
                'Validate the reply on the server like any other client input, and time out if it never comes.',
              ],
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const perPlayerConnectionLeak: Rule = {
  id: 'performance.connection-leak-per-player',
  version: 1,
  category: 'performance',
  title: 'Connection made per player is never disconnected',
  description:
    'Connecting to a global signal each time a player or character spawns leaks a connection every time.',
  run({ scripts }) {
    const findings: Finding[] = [];
    const globalSignals = new Set([...PER_FRAME_SIGNALS, 'OnServerEvent', 'OnClientEvent']);
    for (const script of scripts.filter((s) => !s.script.disabled)) {
      const { tokens } = script;
      if (
        tokens.some(
          (t) => isName(t, 'Disconnect') || (t.kind === 'name' && CLEANUP_NAME.test(t.value)),
        )
      ) {
        continue;
      }
      const spawns = handlersFor(script, new Set(['PlayerAdded', 'CharacterAdded']));
      if (spawns.length === 0) {
        continue;
      }
      for (const inner of handlersFor(script, globalSignals)) {
        const outer = within(spawns, inner.at);
        if (!outer) {
          continue;
        }
        const token = tokens[inner.at];
        findings.push(
          makeFinding(this, {
            severity: 'medium',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} connects to ${inner.event} inside a ${outer.event} handler and never disconnects.`,
            impact:
              'Every join or respawn adds another connection that lives until the server shuts down. Each one keeps its player or character in memory and runs again on every event, so server memory and CPU climb with server age. In Creator Hub this shows up as memory that never comes back down.',
            key: line(token),
            at: { script, token },
            recommendation: {
              summary:
                'Keep the connection and disconnect it when the player or character goes away.',
              steps: [
                'Store the value returned by :Connect().',
                'Call :Disconnect() on it in PlayerRemoving, or when the character’s Destroying or Humanoid.Died fires.',
                'Or connect once at the top of the script and loop over players inside it.',
              ],
              example: `local conn = RunService.Heartbeat:Connect(update)
player.AncestryChanged:Connect(function()
\tif not player.Parent then conn:Disconnect() end
end)`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

const PLAYER_KEYS = new Set(['player', 'plr', 'Player', 'UserId', 'userId']);

export const playerTableNotCleared: Rule = {
  id: 'performance.player-table-not-cleared',
  version: 1,
  category: 'performance',
  title: 'Per-player table is never cleared',
  description: 'Entries keyed by player are added but never set to nil when the player leaves.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side !== 'client')) {
      const { tokens } = script;
      const stored = new Map<string, number>();
      const cleared = new Set<string>();
      for (let i = 1; i < tokens.length; i++) {
        const name = tokens[i - 1];
        if (name?.kind !== 'name' || !isSymbol(tokens[i], '[') || isSymbol(tokens[i - 2], '.')) {
          continue;
        }
        const close = findClosingBracket(tokens, i);
        if (!isSymbol(tokens[close + 1], '=')) {
          continue;
        }
        if (isKeyword(tokens[close + 2], 'nil')) {
          cleared.add(name.value);
          continue;
        }
        const key = tokens.slice(i + 1, close);
        if (
          key.some((t) => t.kind === 'name' && PLAYER_KEYS.has(t.value)) &&
          !stored.has(name.value)
        ) {
          stored.set(name.value, i - 1);
        }
      }
      for (const call of findCalls(tokens, 'clear')) {
        const target = tokens[call.openParen + 1];
        if (call.receiver === 'table' && target?.kind === 'name') {
          cleared.add(target.value);
        }
      }
      for (const [name, index] of stored) {
        if (cleared.has(name)) {
          continue;
        }
        const token = tokens[index];
        findings.push(
          makeFinding(this, {
            severity: 'medium',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} stores entries in ${name}[player] but never sets them back to nil.`,
            impact:
              'Every player who ever joined stays in the table, and a Player key also keeps the whole Player object alive. Server memory grows with server age and never drops, which shows up as rising memory on long-running servers.',
            key: name,
            at: { script, token },
            recommendation: {
              summary: 'Remove the entry when the player leaves.',
              steps: [
                `Add Players.PlayerRemoving:Connect(function(player) ${name}[player] = nil end).`,
              ],
            },
          }),
        );
      }
    }
    return findings;
  },
};

function findClosingBracket(tokens: readonly Token[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (isSymbol(tokens[i], '[')) {
      depth++;
    } else if (isSymbol(tokens[i], ']')) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return tokens.length - 1;
}

/** True when the loop at `doIndex` waits with no argument or less than 0.1 seconds. */
function loopIsTight(tokens: readonly Token[], start: number, end: number): boolean {
  for (const name of ['wait', 'Wait']) {
    for (const call of findCalls(tokens, name)) {
      if (call.index <= start || call.index >= end) {
        continue;
      }
      if (call.closeParen === call.openParen + 1) {
        return true;
      }
      const arg = tokens[call.openParen + 1];
      if (
        arg?.kind === 'number' &&
        Number(arg.value) < 0.1 &&
        isSymbol(tokens[call.openParen + 2], ')')
      ) {
        return true;
      }
    }
  }
  return false;
}

export const remoteFiredEveryFrame: Rule = {
  id: 'performance.remote-fired-every-frame',
  version: 1,
  category: 'performance',
  title: 'Remote fired every frame',
  description:
    'Firing a RemoteEvent from Heartbeat or a tight loop sends a packet per frame per player.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled)) {
      const { tokens } = script;
      const handlers = handlersFor(script, PER_FRAME_SIGNALS);
      const loops: { start: number; end: number }[] = [];
      for (let i = 0; i < tokens.length; i++) {
        if (
          isKeyword(tokens[i], 'while') &&
          isKeyword(tokens[i + 1], 'true') &&
          isKeyword(tokens[i + 2], 'do')
        ) {
          const end = findBlockEnd(tokens, i + 2);
          if (loopIsTight(tokens, i, end)) {
            loops.push({ start: i, end });
          }
        }
      }
      if (handlers.length === 0 && loops.length === 0) {
        continue;
      }
      for (const method of FIRE_METHODS) {
        for (const call of findCalls(tokens, method)) {
          if (call.style !== 'method') {
            continue;
          }
          const handler = within(handlers, call.index);
          const loop = loops.find((l) => call.index > l.start && call.index < l.end);
          if (!handler && !loop) {
            continue;
          }
          const token = tokens[call.index];
          findings.push(
            makeFinding(this, {
              severity: 'medium',
              confidence: handler ? 'high' : 'medium',
              title: this.title,
              message: `${script.script.path} calls ${method} ${handler ? `inside a ${handler.event} handler` : 'in a loop that waits less than 0.1 seconds'}.`,
              impact:
                method === 'FireAllClients'
                  ? 'This sends about 60 packets a second to every player. Roblox caps each player at roughly 50 KB/s, so updates queue up, remotes arrive late and players on weak connections lag or time out. It shows as high Data Receive in the network stats.'
                  : 'This sends about 60 packets a second. Remotes start queueing, other remotes arrive late, and players on weak connections lag. It shows as high Data Send or Receive in the network stats.',
              key: line(token),
              at: { script, token },
              recommendation: {
                summary: 'Send changes, not frames, and batch what you send.',
                steps: [
                  'Only fire when the value actually changed.',
                  'Batch updates and send them on a slower timer (for example 10 times a second).',
                  'Use UnreliableRemoteEvent for fast, disposable updates such as positions or effects.',
                  'Let the client simulate visuals locally instead of streaming them from the server.',
                ],
              },
            }),
          );
        }
      }
    }
    return findings;
  },
};

export const DATA_AND_NETWORK_RULES: Rule[] = [
  setAsyncForPlayerData,
  missingSessionLock,
  dataStorePerFrame,
  remoteTriggersDataStore,
  serverInvokesClient,
  perPlayerConnectionLeak,
  playerTableNotCleared,
  remoteFiredEveryFrame,
];
