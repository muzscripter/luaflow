import { maskSecrets, type Finding, type SourceScript } from '@luaflow/guardian';

/** One script as the review sees it: secrets masked, maybe cut to fit the budget. */
export interface ReviewScript {
  path: string;
  className: SourceScript['className'];
  side: SourceScript['side'];
  lines: string[];
  /** True when only the first part of the script fits the budget. */
  truncated: boolean;
}

export interface ScriptSelection {
  scripts: ReviewScript[];
  /** Scripts worth reading that did not fit. */
  skipped: number;
}

/** About 45k input tokens of code: enough for the core of most games, cheap enough per run. */
export const REVIEW_CHAR_BUDGET = 160_000;
const MAX_SCRIPT_CHARS = 30_000;
const MAX_SCRIPTS = 60;
const MAX_LINE = 400;

const SIGNALS: [RegExp, number][] = [
  [/\bOnServerEvent\b|\bOnServerInvoke\b/, 5],
  [/\bDataStoreService\b|:GetDataStore\b|:UpdateAsync\b|:SetAsync\b|\bMemoryStoreService\b/, 5],
  [/\bProcessReceipt\b|\bMarketplaceService\b/, 5],
  [/\bloadstring\b|\brequire\s*\(\s*\d/, 4],
  [/\bHttpService\b/, 2],
  [/\bPlayerAdded\b|\bPlayerRemoving\b|\bCharacterAdded\b|\bBindToClose\b/, 2],
  [/\bHeartbeat\b|\bRenderStepped\b|\bStepped\b|\bwhile\s+true\b/, 2],
  [/:FireServer\b|:FireAllClients\b|:FireClient\b|:InvokeServer\b/, 1],
];

function score(script: SourceScript, flagged: Set<string>): number {
  let total = script.side === 'server' ? 2 : script.side === 'shared' ? 1 : 0;
  for (const [pattern, weight] of SIGNALS) {
    if (pattern.test(script.source)) {
      total += weight;
    }
  }
  if (flagged.has(script.path)) {
    total += 4;
  }
  return total;
}

/**
 * Picks the scripts most likely to hold exploits, data loss or leaks: server code that handles
 * remotes, saves, purchases or per-frame work, plus anything Guardian already flagged.
 * Scripts with none of those signals are not sent at all.
 */
export function selectScripts(scripts: SourceScript[], findings: Finding[]): ScriptSelection {
  const flagged = new Set(findings.flatMap((f) => (f.location ? [f.location.scriptPath] : [])));
  const ranked = scripts
    .filter((s) => !s.disabled && s.source.trim().length > 0)
    .map((s) => ({ script: s, score: score(s, flagged) }))
    // Client-only code with no network or game-loop signal is not worth the tokens.
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score || a.script.path.localeCompare(b.script.path));

  const picked: ReviewScript[] = [];
  let used = 0;
  let skipped = 0;
  for (const { script } of ranked) {
    const room = Math.min(MAX_SCRIPT_CHARS, REVIEW_CHAR_BUDGET - used);
    if (picked.length >= MAX_SCRIPTS || room < 2_000) {
      skipped++;
      continue;
    }
    const lines: string[] = [];
    let size = 0;
    let truncated = false;
    for (const raw of script.source.split(/\r?\n/)) {
      const line = maskSecrets(raw.length > MAX_LINE ? `${raw.slice(0, MAX_LINE)} …` : raw);
      if (size + line.length + 1 > room) {
        truncated = true;
        break;
      }
      lines.push(line);
      size += line.length + 1;
    }
    used += size;
    picked.push({
      path: script.path,
      className: script.className,
      side: script.side,
      lines,
      truncated,
    });
  }
  return { scripts: picked, skipped };
}
