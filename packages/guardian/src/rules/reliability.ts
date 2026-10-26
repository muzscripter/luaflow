import { makeFinding, type AnalyzedScript, type Finding, type Rule } from '../findings.js';
import {
  findBlockEnd,
  findCalls,
  isInsideProtectedCall,
  isKeyword,
  isName,
  isSymbol,
} from '../luau/analysis.js';

const DATASTORE_METHODS = ['GetAsync', 'SetAsync', 'UpdateAsync', 'IncrementAsync', 'RemoveAsync'];
const WRITE_METHODS = new Set(['SetAsync', 'UpdateAsync', 'IncrementAsync']);

function usesDataStores(script: AnalyzedScript): boolean {
  return script.tokens.some(
    (t) =>
      t.kind === 'name' &&
      (t.value === 'DataStoreService' ||
        t.value === 'GetDataStore' ||
        t.value === 'GetOrderedDataStore'),
  );
}

function dataStoreCalls(script: AnalyzedScript) {
  if (!usesDataStores(script)) {
    return [];
  }
  return DATASTORE_METHODS.flatMap((method) =>
    findCalls(script.tokens, method)
      .filter((call) => call.style === 'method' && call.receiver !== 'HttpService')
      .map((call) => ({ call, method })),
  ).sort((a, b) => a.call.index - b.call.index);
}

export const unprotectedDataStoreCalls: Rule = {
  id: 'reliability.datastore-without-pcall',
  version: 1,
  category: 'reliability',
  title: 'DataStore requests are not wrapped in pcall',
  description: 'DataStore calls are network requests that can fail and throw.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side !== 'client')) {
      const unprotected = dataStoreCalls(script).filter(
        ({ call }) => !isInsideProtectedCall(script.tokens, call.index),
      );
      const first = unprotected[0];
      if (!first) {
        continue;
      }
      const methods = [...new Set(unprotected.map((u) => u.method))];
      findings.push(
        makeFinding(this, {
          severity: 'medium',
          confidence: 'medium',
          title: this.title,
          message: `${script.script.path} makes ${unprotected.length} DataStore call(s) outside pcall (${methods.join(', ')}).`,
          impact:
            'When Roblox’s DataStore service is slow or rate limited, these calls throw. The script stops at that point, which can skip saving, leave players without their data, or overwrite good data with defaults.',
          key: methods.join(','),
          at: { script, token: script.tokens[first.call.index] },
          recommendation: {
            summary: 'Wrap each DataStore call in pcall and handle failure explicitly.',
            steps: [
              'Use pcall around GetAsync/UpdateAsync and check the success flag.',
              'If loading fails, do not let the player play with default data that will later be saved over their real data.',
              'Retry with backoff for transient errors.',
            ],
            example: `local ok, data = pcall(function()
\treturn store:GetAsync(key)
end)
if not ok then
\twarn("Failed to load data for", key, data)
\t-- keep the player's session read-only or retry, never save defaults over real data
\treturn
end`,
          },
        }),
      );
    }
    return findings;
  },
};

export const missingBindToClose: Rule = {
  id: 'reliability.no-bind-to-close',
  version: 1,
  category: 'reliability',
  title: 'Player data may be lost when a server shuts down',
  description: 'Games that save to DataStores should save remaining players in game:BindToClose.',
  run({ scripts }) {
    const serverScripts = scripts.filter((s) => !s.script.disabled && s.script.side !== 'client');
    // Only scripts that save player data on leave depend on BindToClose; receipt bookkeeping
    // and one-off writes do not.
    const writer = serverScripts
      .filter((script) => script.tokens.some((t) => isName(t, 'PlayerRemoving')))
      .map((script) => ({
        script,
        call: dataStoreCalls(script).find((c) => WRITE_METHODS.has(c.method)),
      }))
      .find((entry) => entry.call !== undefined);
    if (!writer?.call) {
      return [];
    }
    const hasBindToClose = serverScripts.some((s) => findCalls(s.tokens, 'BindToClose').length > 0);
    if (hasBindToClose) {
      return [];
    }
    return [
      makeFinding(this, {
        severity: 'medium',
        confidence: 'medium',
        title: this.title,
        message: `${writer.script.script.path} saves player data when players leave, but no script calls game:BindToClose.`,
        impact:
          'When a server shuts down (updates, crashes, the last player leaving) PlayerRemoving saves may not finish. Players lose the progress made since their last save.',
        key: 'missing',
        at: { script: writer.script, token: writer.script.tokens[writer.call.call.index] },
        recommendation: {
          summary: 'Save every remaining player in BindToClose.',
          steps: [
            'Call game:BindToClose with a function that saves all players in parallel.',
            'Wait for the saves to finish before returning (the server allows up to 30 seconds).',
          ],
          example: `game:BindToClose(function()
\tlocal remaining = 0
\tfor _, player in Players:GetPlayers() do
\t\tremaining += 1
\t\ttask.spawn(function()
\t\t\tsavePlayer(player)
\t\t\tremaining -= 1
\t\tend)
\tend
\twhile remaining > 0 do
\t\ttask.wait()
\tend
end)`,
        },
      }),
    ];
  },
};

const YIELDS = new Set(['wait', 'Wait', 'yield', 'WaitForChild', 'sleep']);

export const unyieldingLoop: Rule = {
  id: 'performance.loop-without-yield',
  version: 1,
  category: 'performance',
  title: 'Infinite loop never yields',
  description:
    '`while true do` without a wait freezes the script, and on the client the whole game.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled)) {
      const { tokens } = script;
      for (let i = 0; i < tokens.length; i++) {
        if (
          !isKeyword(tokens[i], 'while') ||
          !isKeyword(tokens[i + 1], 'true') ||
          !isKeyword(tokens[i + 2], 'do')
        ) {
          continue;
        }
        const end = findBlockEnd(tokens, i + 2);
        let yields = false;
        for (let k = i + 3; k < end; k++) {
          const t = tokens[k];
          if (
            t?.kind === 'name' &&
            YIELDS.has(t.value) &&
            (isSymbol(tokens[k + 1], '(') || isSymbol(tokens[k - 1], ':'))
          ) {
            yields = true;
            break;
          }
          // Any call to a function we cannot see might yield; only flag loops with no calls at all
          // to user functions that could be yielding.
          if (
            t?.kind === 'name' &&
            isSymbol(tokens[k + 1], '(') &&
            !isSymbol(tokens[k - 1], '.') &&
            !isSymbol(tokens[k - 1], ':') &&
            ![
              'print',
              'warn',
              'math',
              'tostring',
              'tonumber',
              'type',
              'typeof',
              'pairs',
              'ipairs',
              'next',
              'select',
            ].includes(t.value)
          ) {
            yields = true;
            break;
          }
          if (isKeyword(t, 'break') || isKeyword(t, 'return')) {
            yields = true;
            break;
          }
        }
        if (yields) {
          continue;
        }
        findings.push(
          makeFinding(this, {
            severity: 'high',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} has a while true do loop with no wait, yield, break or return.`,
            impact:
              'Luau runs one thread at a time. A loop that never yields hangs the script until Roblox kills it with "Script timeout", and on the client it freezes the game for the player.',
            key: String(tokens[i]?.line ?? i),
            at: { script, token: tokens[i] },
            recommendation: {
              summary: 'Yield inside the loop, or use an event instead of polling.',
              steps: [
                'Add task.wait() (or a longer interval) inside the loop.',
                'Prefer events such as RunService.Heartbeat or Changed signals over busy loops.',
              ],
              example: `while true do
\tupdate()
\ttask.wait(1)
end`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const deprecatedScheduling: Rule = {
  id: 'quality.deprecated-scheduler-globals',
  version: 1,
  category: 'quality',
  title: 'Deprecated wait, spawn or delay',
  description: 'The legacy scheduling globals are throttled; the task library replaces them.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled)) {
      const { tokens } = script;
      // `local function wait()` or `local wait = ...` shadows the global.
      const locallyDefined = new Set(
        tokens
          .map((t, i) =>
            t.kind === 'name' &&
            (isKeyword(tokens[i - 1], 'function') || isKeyword(tokens[i - 1], 'local'))
              ? t.value
              : null,
          )
          .filter((v): v is string => v !== null),
      );
      const hits = ['wait', 'spawn', 'delay']
        .filter((name) => !locallyDefined.has(name))
        .flatMap((name) =>
          findCalls(tokens, name)
            .filter((c) => c.style === 'plain')
            .map((c) => ({ c, name })),
        )
        .sort((a, b) => a.c.index - b.c.index);
      const first = hits[0];
      if (!first) {
        continue;
      }
      const names = [...new Set(hits.map((h) => h.name))];
      findings.push(
        makeFinding(this, {
          severity: 'low',
          confidence: 'high',
          title: this.title,
          message: `${script.script.path} uses ${names.join(', ')} ${hits.length} time(s).`,
          impact:
            'The legacy globals run on a throttled scheduler and can resume much later than requested under load, which makes timers and cooldowns unreliable.',
          key: names.join(','),
          at: { script, token: tokens[first.c.index] },
          recommendation: {
            summary: 'Use task.wait, task.spawn and task.delay.',
            steps: [
              'Replace wait() with task.wait(), spawn(f) with task.spawn(f) and delay(t, f) with task.delay(t, f).',
            ],
          },
        }),
      );
    }
    return findings;
  },
};

export const clientWritesLeaderstats: Rule = {
  id: 'quality.client-writes-leaderstats',
  version: 1,
  category: 'quality',
  title: 'Client script changes leaderstats',
  description: 'Changes made by LocalScripts do not replicate to the server.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => !s.script.disabled && s.script.side === 'client')) {
      const { tokens } = script;
      for (let i = 0; i < tokens.length; i++) {
        if (!isName(tokens[i], 'Value') || !isSymbol(tokens[i - 1], '.')) {
          continue;
        }
        const op = tokens[i + 1];
        if (!(isSymbol(op, '=') || isSymbol(op, '+=') || isSymbol(op, '-='))) {
          continue;
        }
        const chain = tokens.slice(Math.max(0, i - 10), i).some((t) => isName(t, 'leaderstats'));
        if (!chain) {
          continue;
        }
        findings.push(
          makeFinding(this, {
            severity: 'medium',
            confidence: 'medium',
            title: this.title,
            message: `${script.script.path} assigns a leaderstats value from the client.`,
            impact:
              'The change only exists on that player’s screen. The server, other players and your save system never see it, so progress appears and then disappears.',
            key: String(i),
            at: { script, token: tokens[i] },
            recommendation: {
              summary: 'Change stats on the server.',
              steps: [
                'Fire a RemoteEvent describing what the player did.',
                'Validate it on the server and update leaderstats there.',
              ],
            },
          }),
        );
        break;
      }
    }
    return findings;
  },
};

export const RELIABILITY_RULES: Rule[] = [
  unprotectedDataStoreCalls,
  missingBindToClose,
  unyieldingLoop,
  clientWritesLeaderstats,
  deprecatedScheduling,
];
