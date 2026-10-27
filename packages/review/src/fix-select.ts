import type { FixFocus } from '@luaflow/contracts';
import { maskSecrets, type SourceScript } from '@luaflow/guardian';
import type { ReviewScript } from './select.js';

/** About 30k input tokens of code: fixes need less than a full review. */
export const FIX_CHAR_BUDGET = 110_000;
const MAX_SCRIPT_CHARS = 25_000;
const MAX_SCRIPTS = 40;
const MAX_LINE = 400;

const LOOPS: [RegExp, number] = [/\bHeartbeat\b|\bRenderStepped\b|\bStepped\b|\bwhile\s+true\b/, 4];
const CONNECTIONS: [RegExp, number] = [/:Connect\s*\(|\bPlayerAdded\b|\bCharacterAdded\b/, 2];

/** What makes a script worth reading for each kind of problem. */
const SIGNALS: Record<FixFocus, [RegExp, number][]> = {
  client_crash: [
    LOOPS,
    [/\bInstance\.new\b|:Clone\s*\(/, 3],
    [/\bLocalPlayer\b|\bPlayerGui\b|\bUserInputService\b/, 2],
    [/\bpcall\b|\berror\s*\(/, 1],
    CONNECTIONS,
  ],
  server_memory: [
    [/\bPlayerAdded\b|\bPlayerRemoving\b|\bCharacterAdded\b/, 4],
    [/\bInstance\.new\b|:Clone\s*\(/, 3],
    [/:Connect\s*\(/, 2],
    [/\btable\.insert\b|\[[^\]]+\]\s*=/, 2],
    [/:Destroy\s*\(|:Disconnect\s*\(/, 1],
    LOOPS,
  ],
  frame_rate: [
    LOOPS,
    [/:GetDescendants\s*\(|:GetChildren\s*\(/, 3],
    [/\bRaycast\b|:GetPartsInPart\b|\bFindPartOnRay\b/, 3],
    [/\bInstance\.new\b|:Clone\s*\(/, 2],
    [/:FireAllClients\b|:FireClient\b/, 2],
  ],
  engagement: [
    [/\bPlayerAdded\b|\bCharacterAdded\b/, 3],
    [/\bStarterGui\b|\bPlayerGui\b|\bTeleportService\b/, 2],
    [/\bDataStoreService\b|:GetDataStore\b/, 2],
    [/:WaitForChild\s*\(|\btask\.wait\s*\(\s*\d/, 2],
    [/\bpcall\b/, 1],
  ],
  monetization: [
    [/\bProcessReceipt\b|\bMarketplaceService\b/, 5],
    [/:PromptProductPurchase\b|:PromptGamePassPurchase\b|:UserOwnsGamePassAsync\b/, 4],
    [/\bDataStoreService\b|:UpdateAsync\b|:SetAsync\b/, 2],
  ],
};

function score(script: SourceScript, focus: FixFocus): number {
  let total = 0;
  for (const [pattern, weight] of SIGNALS[focus]) {
    if (pattern.test(script.source)) {
      total += weight;
    }
  }
  // Server memory lives on the server; client crashes mostly in client code.
  if (focus === 'server_memory' && script.side === 'server') total += 2;
  if (focus === 'client_crash' && script.side !== 'server') total += 2;
  return total;
}

/**
 * Picks the scripts most likely to hold the cause of one problem. Scripts with no signal for it
 * are not sent. Secrets are masked; lines that are cut cannot be matched later, so an edit that
 * touches them is dropped by validation.
 */
export function selectFixScripts(
  scripts: SourceScript[],
  focus: FixFocus,
): { scripts: ReviewScript[]; skipped: number } {
  const ranked = scripts
    .filter((s) => !s.disabled && s.source.trim().length > 0)
    .map((s) => ({ script: s, score: score(s, focus) }))
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score || a.script.path.localeCompare(b.script.path));
  const picked: ReviewScript[] = [];
  let used = 0;
  let skipped = 0;
  for (const { script } of ranked) {
    const room = Math.min(MAX_SCRIPT_CHARS, FIX_CHAR_BUDGET - used);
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
