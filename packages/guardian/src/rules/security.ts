import {
  makeFinding,
  maskSecrets,
  type AnalyzedScript,
  type Finding,
  type Rule,
} from '../findings.js';
import {
  callArguments,
  findCalls,
  functionAt,
  isKeyword,
  isName,
  isSymbol,
} from '../luau/analysis.js';

const isEnabled = (script: AnalyzedScript) => !script.script.disabled;

export const dynamicCodeLoading: Rule = {
  id: 'security.loadstring',
  version: 1,
  category: 'security',
  title: 'Code is compiled at runtime with loadstring',
  description:
    'loadstring runs arbitrary text as code and is a common backdoor and exploit vector.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter(isEnabled)) {
      for (const call of findCalls(script.tokens, 'loadstring')) {
        if (call.style !== 'plain') {
          continue;
        }
        const client = script.script.side === 'client';
        findings.push(
          makeFinding(this, {
            severity: client ? 'low' : 'high',
            confidence: 'high',
            title: this.title,
            message: client
              ? `${script.script.path} calls loadstring from client code, where it is always unavailable.`
              : `${script.script.path} calls loadstring. It only works when ServerScriptService.LoadStringEnabled is on, which lets any string reaching this call execute with full server access.`,
            impact: client
              ? 'The call fails at runtime. Its presence in a client script is also a common sign of copied exploit or obfuscated code.'
              : 'If any part of the string comes from a remote event, HTTP response, DataStore or free model, an attacker can run their own code on your server.',
            key: `${call.index}:${script.tokens[call.openParen + 1]?.value ?? ''}`,
            at: { script, token: script.tokens[call.index] },
            recommendation: {
              summary: 'Replace runtime code compilation with ModuleScripts.',
              steps: [
                'Move the code being compiled into a ModuleScript and require it.',
                'Turn off ServerScriptService.LoadStringEnabled.',
                'If this came from a free model or plugin you did not write, remove it and review what else it added.',
              ],
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const remoteRequire: Rule = {
  id: 'security.require-by-asset-id',
  version: 1,
  category: 'security',
  title: 'Module loaded from the Roblox website by asset id',
  description:
    'require(assetId) downloads code that is not in your place and can change at any time.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter(isEnabled)) {
      for (const call of findCalls(script.tokens, 'require')) {
        if (call.style !== 'plain') {
          continue;
        }
        const args = callArguments(script.tokens, call);
        const numeric = args.length === 1 && args[0]?.kind === 'number';
        const computed = args.some((t) => isName(t, 'tonumber') || isName(t, 'getfenv'));
        if (!numeric && !computed) {
          continue;
        }
        findings.push(
          makeFinding(this, {
            severity: 'critical',
            confidence: numeric ? 'high' : 'medium',
            title: this.title,
            message: numeric
              ? `${script.script.path} calls require(${args[0]?.value ?? ''}), which loads a published module by asset id at runtime.`
              : `${script.script.path} calls require with a computed asset id.`,
            impact:
              'The module’s owner can change its code at any time and it runs with full server access. This is the most common way backdoors hide in free models.',
            key: args.map((t) => t.value).join(' '),
            at: { script, token: script.tokens[call.index] },
            recommendation: {
              summary: 'Copy trusted modules into your place, or remove the require.',
              steps: [
                'If you do not recognize the asset id, delete the script and search the place for other copies.',
                'If the module is yours and trusted, insert it into ServerScriptService and require the instance instead.',
                'Review recently inserted free models and plugins for similar code.',
              ],
              example: `local Module = require(game:GetService("ServerScriptService").MyModule)`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const environmentManipulation: Rule = {
  id: 'security.function-environment',
  version: 1,
  category: 'security',
  title: 'Function environments are read or replaced',
  description:
    'getfenv and setfenv are rarely needed and are frequently used to hide malicious code.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter(isEnabled)) {
      const calls = [
        ...findCalls(script.tokens, 'getfenv'),
        ...findCalls(script.tokens, 'setfenv'),
      ].filter((c) => c.style === 'plain');
      const first = calls.sort((a, b) => a.index - b.index)[0];
      if (!first) {
        continue;
      }
      findings.push(
        makeFinding(this, {
          severity: 'medium',
          confidence: 'medium',
          title: this.title,
          message: `${script.script.path} calls getfenv/setfenv ${calls.length} time(s).`,
          impact:
            'These functions let code look up or swap globals by name, which hides what it really calls. They also disable Luau optimizations for the whole script.',
          key: String(calls.length),
          at: { script, token: script.tokens[first.index] },
          recommendation: {
            summary: 'Remove environment manipulation, or confirm the code is yours.',
            steps: [
              'Replace dynamic global lookups with direct references or ModuleScripts.',
              'If the script came from a free model, inspect what it calls through the environment before keeping it.',
            ],
          },
        }),
      );
    }
    return findings;
  },
};

export const obfuscatedSource: Rule = {
  id: 'security.obfuscated-source',
  version: 1,
  category: 'security',
  title: 'Script appears to be obfuscated',
  description: 'Obfuscated code cannot be reviewed and is a strong indicator of a backdoor.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter(isEnabled)) {
      const signals: string[] = [];
      const source = script.script.source;
      if (source.length === 0) {
        continue;
      }
      const longest = script.lines.reduce((max, line) => Math.max(max, line.length), 0);
      if (longest > 3000) {
        signals.push(`a ${longest.toLocaleString('en-US')}-character line`);
      }
      const escapes = source.match(/\\\d{2,3}/g)?.length ?? 0;
      if (escapes > 150) {
        signals.push(`${escapes} numeric string escapes`);
      }
      const charCalls = findCalls(script.tokens, 'char').filter((c) => c.receiver === 'string');
      const bigCharCall = charCalls.find(
        (c) => callArguments(script.tokens, c).filter((t) => t.kind === 'number').length > 40,
      );
      if (bigCharCall) {
        signals.push('string.char called with long lists of character codes');
      }
      const names = script.tokens.filter((t) => t.kind === 'name');
      const mangled = names.filter(
        (t) => /^[Il1]{6,}$/.test(t.value) || /^_0x[0-9a-f]{3,}$/i.test(t.value),
      );
      if (names.length > 50 && mangled.length / names.length > 0.15) {
        signals.push('mangled identifier names');
      }
      if (signals.length === 0) {
        continue;
      }
      const strong = signals.length >= 2;
      findings.push(
        makeFinding(this, {
          severity: strong ? 'high' : 'medium',
          confidence: strong ? 'high' : 'low',
          title: this.title,
          message: `${script.script.path} shows ${signals.join(', ')}.`,
          impact:
            'You cannot review what obfuscated code does. Backdoors in free models and plugins are usually obfuscated so they survive a quick look.',
          key: signals.join('|'),
          at: { script, token: script.tokens[0] },
          recommendation: {
            summary:
              'Remove the script unless you wrote it or obtained it from a source you trust.',
            steps: [
              'Check where the script came from (free model, plugin, collaborator).',
              'If you cannot account for it, delete it and audit the place again.',
              'Licensed obfuscated code from a vendor you trust can be marked as accepted.',
            ],
          },
        }),
      );
    }
    return findings;
  },
};

const SECRET_TESTS: { pattern: RegExp; label: string }[] = [
  {
    pattern: /discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{20,}/i,
    label: 'a Discord webhook URL',
  },
  { pattern: /_\|WARNING:-DO-NOT-SHARE-THIS/, label: 'a Roblox account cookie' },
  { pattern: /\bsk-[A-Za-z0-9_-]{20,}/, label: 'an API secret key' },
  { pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}/, label: 'a GitHub token' },
  { pattern: /\bAKIA[0-9A-Z]{16}\b/, label: 'an AWS access key id' },
];

export const hardcodedSecrets: Rule = {
  id: 'security.hardcoded-secret',
  version: 1,
  category: 'security',
  title: 'Credential stored in a script',
  description: 'Secrets in source travel with every copy of the place file.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts) {
      for (const token of script.tokens) {
        if (token.kind !== 'string') {
          continue;
        }
        const match = SECRET_TESTS.find((test) => test.pattern.test(token.value));
        if (!match) {
          continue;
        }
        const client = script.script.side !== 'server';
        findings.push(
          makeFinding(this, {
            severity: client || match.label.includes('cookie') ? 'critical' : 'high',
            confidence: 'high',
            title: this.title,
            message: `${script.script.path} contains ${match.label}${client ? ' in code that is sent to players' : ''}.`,
            impact: client
              ? 'Client and shared scripts are downloaded by every player, so anyone can read this credential and use it.'
              : 'Anyone with edit access, a copy of the place file, or an uncopylocked version can read and abuse this credential.',
            key: maskSecrets(token.value),
            at: { script, token },
            recommendation: {
              summary: 'Revoke the credential and keep secrets out of source.',
              steps: [
                'Revoke or rotate the credential now; assume it has been seen.',
                'Store secrets with Roblox Secrets (HttpService:GetSecret) and read them only from server scripts.',
                match.label.includes('Discord')
                  ? 'Proxy webhook traffic through your own server so the webhook URL never ships with the game.'
                  : 'Never put credentials in LocalScripts or ReplicatedStorage.',
              ],
            },
          }),
        );
      }
    }
    return findings;
  },
};

/** Statements like `x.Value = param`, `x.Value += param`, `x.Value = x.Value + param`. */
function usesParamInValueWrite(
  script: AnalyzedScript,
  start: number,
  end: number,
  params: Set<string>,
) {
  const { tokens } = script;
  for (let i = start; i < end; i++) {
    if (!isName(tokens[i], 'Value') || !isSymbol(tokens[i - 1], '.')) {
      continue;
    }
    const op = tokens[i + 1];
    if (!(isSymbol(op, '=') || isSymbol(op, '+=') || isSymbol(op, '-=') || isSymbol(op, '*='))) {
      continue;
    }
    // Scan the right-hand side up to the next statement boundary.
    for (let k = i + 2; k < Math.min(end, i + 14); k++) {
      const t = tokens[k];
      if (
        t?.kind === 'keyword' &&
        !['and', 'or', 'not', 'nil', 'true', 'false'].includes(t.value)
      ) {
        break;
      }
      // `Prices[id]` is a server-side lookup keyed by the request, which is the safe pattern.
      if (
        t?.kind === 'name' &&
        params.has(t.value) &&
        !isSymbol(tokens[k - 1], '.') &&
        !isSymbol(tokens[k - 1], '[')
      ) {
        return { index: i, param: t.value };
      }
    }
  }
  return null;
}

export const remoteTrustsClient: Rule = {
  id: 'security.remote-trusts-client-value',
  version: 1,
  category: 'security',
  title: 'Server applies a value sent by the client',
  description: 'Remote handlers must not write client-supplied amounts into player state.',
  run({ scripts }) {
    const findings: Finding[] = [];
    for (const script of scripts.filter((s) => isEnabled(s) && s.script.side !== 'client')) {
      const { tokens } = script;
      for (let i = 0; i < tokens.length; i++) {
        const isEvent = isName(tokens[i], 'OnServerEvent');
        const isInvoke = isName(tokens[i], 'OnServerInvoke');
        if (!isEvent && !isInvoke) {
          continue;
        }
        // OnServerEvent:Connect(function(player, ...) or OnServerInvoke = function(player, ...)
        let fnIndex = -1;
        for (let k = i + 1; k < Math.min(tokens.length, i + 6); k++) {
          if (isKeyword(tokens[k], 'function')) {
            fnIndex = k;
            break;
          }
        }
        if (fnIndex === -1) {
          continue;
        }
        const span = functionAt(tokens, fnIndex);
        if (!span || span.params.length < 2) {
          continue;
        }
        const clientParams = new Set(span.params.slice(1).filter((p) => p !== '...'));
        const hit = usesParamInValueWrite(script, span.start, span.end, clientParams);
        if (!hit) {
          continue;
        }
        findings.push(
          makeFinding(this, {
            severity: 'high',
            confidence: 'medium',
            title: this.title,
            message: `A ${isEvent ? 'RemoteEvent' : 'RemoteFunction'} handler in ${script.script.path} writes the client-supplied argument "${hit.param}" into a .Value.`,
            impact:
              'Exploiters can fire remotes with any arguments. If the amount comes from the client, they can give themselves unlimited currency, items or stats.',
            key: `${hit.param}`,
            at: { script, token: tokens[hit.index] },
            recommendation: {
              summary: 'Decide amounts on the server and treat remote arguments as requests.',
              steps: [
                'Send only what the player wants (for example an item id), never prices or amounts.',
                'Look up the price or reward on the server and validate the request (ownership, cooldowns, distance).',
                'Type-check every argument (typeof) and reject anything unexpected.',
              ],
              example: `buyItem.OnServerEvent:Connect(function(player, itemId)
\tif typeof(itemId) ~= "string" then return end
\tlocal item = ShopItems[itemId] -- server-side table
\tif not item then return end
\tlocal coins = player.leaderstats.Coins
\tif coins.Value < item.Price then return end
\tcoins.Value -= item.Price
\tgrantItem(player, itemId)
end)`,
            },
          }),
        );
      }
    }
    return findings;
  },
};

export const SECURITY_RULES: Rule[] = [
  remoteRequire,
  dynamicCodeLoading,
  hardcodedSecrets,
  remoteTrustsClient,
  obfuscatedSource,
  environmentManipulation,
];
