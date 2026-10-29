/**
 * Reads script text for the funnel setup planner: where the shipLua SDK is, how scripts load it,
 * which handlers run when a player acts, gets a reward or buys something. Pattern matching only;
 * script text is data and is never run.
 */

export interface SetupScript {
  path: string;
  className: 'Script' | 'LocalScript' | 'ModuleScript';
  source: string;
  disabled?: boolean | undefined;
  runContext?: number | undefined;
}

const CLIENT_RUN_CONTEXT = 2;
const SERVER_ROOTS = /^(ServerScriptService|ServerStorage)\./;

/** Scripts that run on the server: tracking calls only work there. */
export function isServerScript(script: SetupScript): boolean {
  if (script.className === 'LocalScript') return false;
  if (script.className === 'Script') return script.runContext !== CLIENT_RUN_CONTEXT;
  return SERVER_ROOTS.test(script.path);
}

export function linesOf(source: string): string[] {
  return source.replace(/\r\n/g, '\n').split('\n');
}

export function indentOf(line: string): string {
  return /^[\t ]*/.exec(line)?.[0] ?? '';
}

/** Indentation of the body under a header line: the next non-blank deeper line, or one tab. */
export function bodyIndent(lines: string[], header: number): string {
  const base = indentOf(lines[header] ?? '');
  for (let index = header + 1; index < Math.min(lines.length, header + 6); index += 1) {
    const line = lines[index] ?? '';
    if (line.trim() === '') continue;
    const indent = indentOf(line);
    return indent.length > base.length ? indent : `${base}\t`;
  }
  return `${base}\t`;
}

export function countOccurrences(text: string, needle: string): number {
  if (needle === '') return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const at = text.indexOf(needle, from);
    if (at < 0) return count;
    count += 1;
    from = at + needle.length;
  }
}

export interface SdkFound {
  version: string | null;
  modulePath: string | null;
  /** `require(...)` as the place already writes it, when a server script loads the SDK. */
  requireExpression: string | null;
  started: boolean;
}

const SDK_CONFIG = /(^|\.)shiplua\.Config$/i;
const SDK_VERSION = /SDK_VERSION\s*=\s*"([^"]+)"/;
const REQUIRE_LINE =
  /^[\t ]*local[\t ]+([A-Za-z_]\w*)[\t ]*=[\t ]*(require[\t ]*\(.*shiplua.*\))[\t ]*(?:--.*)?$/im;

/** Where the place keeps the SDK, its version, and whether a server script starts it. */
export function findSdk(scripts: SetupScript[]): SdkFound {
  let version: string | null = null;
  let modulePath: string | null = null;
  for (const script of scripts) {
    if (!SDK_CONFIG.test(script.path)) continue;
    const match = SDK_VERSION.exec(script.source);
    if (!match?.[1]) continue;
    version = match[1];
    modulePath = script.path.replace(/\.Config$/, '');
    break;
  }
  let requireExpression: string | null = null;
  let started = false;
  for (const script of scripts) {
    if (!isServerScript(script)) continue;
    const loaded = requireVariable(script.source);
    if (!loaded) continue;
    requireExpression ??= loaded.expression;
    const init = new RegExp(`\\b${loaded.name}[.:]Init\\s*\\(`);
    if (init.test(script.source)) {
      requireExpression = loaded.expression;
      started = true;
      break;
    }
  }
  return { version, modulePath, requireExpression, started };
}

/** The local a script loads the SDK into, e.g. `local ShipLua = require(...)`. */
export function requireVariable(source: string): { name: string; expression: string } | null {
  const match = REQUIRE_LINE.exec(source);
  if (!match?.[1] || !match[2]) return null;
  return { name: match[1], expression: match[2].trim() };
}

/** `require(game:GetService("ServerScriptService"):WaitForChild("ShipLua"))` for a full name. */
export function requireFor(modulePath: string | null): string {
  const parts = (modulePath ?? 'ServerScriptService.ShipLua').split('.');
  const [service, ...rest] = parts;
  const chain = rest.map((name) => `:WaitForChild(${luaString(name)})`).join('');
  return `require(game:GetService(${luaString(service ?? 'ServerScriptService')})${chain})`;
}

export function luaString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

/** Event names (Funnel:Step) the place already sends with TrackFunnelStep. */
export function trackedFunnelSteps(scripts: SetupScript[]): Set<string> {
  const names = new Set<string>();
  const call = /TrackFunnelStep\s*\(\s*[^,]+,\s*"([^"]+)"\s*,\s*[^,]+,\s*"([^"]+)"/g;
  for (const script of scripts) {
    for (const match of script.source.matchAll(call)) {
      names.add(`${match[1]}:${match[2]}`);
    }
  }
  return names;
}

export function usesOtherAnalytics(scripts: SetupScript[]): boolean {
  const other =
    /GameAnalytics|AnalyticsService\s*:\s*Log(?:OnboardingFunnelStep|FunnelStep|ProgressionEvent|EconomyEvent|CustomEvent)Event/;
  return scripts.some((script) => other.test(script.source));
}

export interface Handler {
  script: SetupScript;
  /** 0-based line of the header. */
  line: number;
  header: string;
  player: string;
  /** What triggers it, in plain words: the remote, prompt or function name. */
  name: string;
  kind: 'remote' | 'prompt' | 'click' | 'function';
  body: string;
}

const REMOTE = /^(.*?)\.OnServerEvent\s*:\s*Connect\s*\(\s*function\s*\(\s*([A-Za-z_]\w*)/;
const PROMPT = /^(.*?)\.Triggered\s*:\s*Connect\s*\(\s*function\s*\(\s*([A-Za-z_]\w*)/;
const CLICK = /^(.*?)\.MouseClick\s*:\s*Connect\s*\(\s*function\s*\(\s*([A-Za-z_]\w*)/;
const NAMED =
  /^[\t ]*(?:local[\t ]+)?function[\t ]+([A-Za-z_][\w.:]*)[\t ]*\([\t ]*(player|plr|Player|p)\b/;
const ONE_LINE = /function\s*\([^)]*\).*\bend\b/;

function triggerName(expression: string): string {
  const child = [
    ...expression.matchAll(/(?:WaitForChild|FindFirstChild)\s*\(\s*["']([^"']+)["']/g),
  ];
  const last = child.at(-1)?.[1];
  if (last) return last;
  const ident = /([A-Za-z_]\w*)\s*$/.exec(expression.trim());
  return ident?.[1] ?? 'a handler';
}

/** Server handlers that receive a player: remotes, prompts, clicks and player functions. */
export function findHandlers(scripts: SetupScript[]): Handler[] {
  const handlers: Handler[] = [];
  for (const script of scripts) {
    if (!isServerScript(script) || script.disabled) continue;
    const lines = linesOf(script.source);
    lines.forEach((header, line) => {
      if (ONE_LINE.test(header)) return;
      const body = lines.slice(line + 1, line + 41).join('\n');
      const add = (kind: Handler['kind'], name: string, player: string) =>
        handlers.push({ script, line, header, player, name, kind, body });
      const remote = REMOTE.exec(header);
      if (remote?.[1] && remote[2]) return add('remote', triggerName(remote[1]), remote[2]);
      const prompt = PROMPT.exec(header);
      if (prompt?.[1] && prompt[2]) return add('prompt', triggerName(prompt[1]), prompt[2]);
      const click = CLICK.exec(header);
      if (click?.[1] && click[2]) return add('click', triggerName(click[1]), click[2]);
      const named = NAMED.exec(header);
      if (named?.[1] && named[2])
        add('function', named[1].split(/[.:]/).at(-1) ?? named[1], named[2]);
    });
  }
  return handlers;
}

const CORE_WORDS =
  /attack|swing|hit|punch|mine|dig|chop|click|tap|shoot|fire|throw|cast|train|lift|craft|build|place|plant|harvest|fish|catch|cook|race|checkpoint|stage|damage|activate|spin|roll|hatch|merge|upgrade|play|start|round/i;
const REWARD_WORDS =
  /reward|claim|daily|chest|gift|prize|bonus|collect|earn|give|award|grant|payout|levelup|quest|win/i;
const SKIP_WORDS =
  /purchase|buy|product|gamepass|receipt|robux|feedback|setting|admin|kick|ban|report|chat|ping|analytics|shiplua|teleport|load|save|data/i;
const CURRENCY_CHANGE =
  /leaderstats|\.Value\s*\+=|\.Value\s*=\s*[^=\n]*\+|\b(?:Coins|Cash|Gems|Money|Gold|XP|Exp)\b/;

export function coreScore(handler: Handler): number {
  if (SKIP_WORDS.test(handler.name)) return 0;
  let score = CORE_WORDS.test(handler.name) ? 2 : 0;
  if (score > 0 && handler.kind !== 'function') score += 1;
  if (score === 0 && (handler.kind === 'prompt' || handler.kind === 'click')) score = 1;
  return score;
}

export function rewardScore(handler: Handler): number {
  if (SKIP_WORDS.test(handler.name)) return 0;
  let score = REWARD_WORDS.test(handler.name) ? 2 : 0;
  if (CURRENCY_CHANGE.test(handler.body)) score += 2;
  return score;
}

export interface PurchaseHandler {
  script: SetupScript;
  line: number;
  header: string;
  kind: 'receipt' | 'gamepass';
  /** The receipt table for ProcessReceipt, the player for a game pass. */
  receipt: string | null;
  player: string | null;
  purchased: string | null;
  tracksReceipt: boolean;
}

const RECEIPT_INLINE = /\bProcessReceipt\s*=\s*function\s*\(\s*([A-Za-z_]\w*)/;
const RECEIPT_NAMED = /\bProcessReceipt\s*=\s*([A-Za-z_][\w.]*)\s*(?:--.*)?$/;
const GAMEPASS =
  /PromptGamePassPurchaseFinished\s*:\s*Connect\s*\(\s*function\s*\(\s*([A-Za-z_]\w*)\s*,\s*[A-Za-z_]\w*\s*,\s*([A-Za-z_]\w*)/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** ProcessReceipt first (developer products), then a game pass purchase handler. */
export function findPurchaseHandler(scripts: SetupScript[]): PurchaseHandler | null {
  let pass: PurchaseHandler | null = null;
  for (const script of scripts) {
    if (!isServerScript(script) || script.disabled) continue;
    const lines = linesOf(script.source);
    const tracksReceipt = /TrackDeveloperProduct\s*\(/.test(script.source);
    for (let line = 0; line < lines.length; line += 1) {
      const text = lines[line] ?? '';
      const inline = RECEIPT_INLINE.exec(text);
      if (inline?.[1] && !ONE_LINE.test(text)) {
        return {
          script,
          line,
          header: text,
          kind: 'receipt',
          receipt: inline[1],
          player: null,
          purchased: null,
          tracksReceipt,
        };
      }
      const named = RECEIPT_NAMED.exec(text);
      if (named?.[1]) {
        const name = escapeRegExp(named[1]);
        const definition = new RegExp(
          `^[\\t ]*(?:local[\\t ]+)?function[\\t ]+${name}[\\t ]*\\([\\t ]*([A-Za-z_]\\w*)|${name}[\\t ]*=[\\t ]*function[\\t ]*\\([\\t ]*([A-Za-z_]\\w*)`,
        );
        const at = lines.findIndex((candidate) => definition.test(candidate));
        const match = at >= 0 ? definition.exec(lines[at] ?? '') : null;
        const receipt = match?.[1] ?? match?.[2];
        if (at >= 0 && receipt && !ONE_LINE.test(lines[at] ?? '')) {
          return {
            script,
            line: at,
            header: lines[at] ?? '',
            kind: 'receipt',
            receipt,
            player: null,
            purchased: null,
            tracksReceipt,
          };
        }
      }
      const gamepass = GAMEPASS.exec(text);
      if (!pass && gamepass?.[1] && gamepass[2] && !ONE_LINE.test(text)) {
        pass = {
          script,
          line,
          header: text,
          kind: 'gamepass',
          receipt: null,
          player: gamepass[1],
          purchased: gamepass[2],
          tracksReceipt,
        };
      }
    }
  }
  return pass;
}

/** A ProcessReceipt that never calls TrackDeveloperProduct, anywhere in the place. */
export function receiptUntracked(scripts: SetupScript[], handler: PurchaseHandler | null): boolean {
  if (!handler || handler.kind !== 'receipt') return false;
  return !scripts.some((script) => /TrackDeveloperProduct\s*\(/.test(script.source));
}
