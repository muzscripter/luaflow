import type { AnalyzedScript } from './findings.js';
import { findCalls } from './luau/analysis.js';
import type { Token } from './luau/lexer.js';

/**
 * Something the place's code shows about a playbook question, with where it was seen. Signals
 * only ever say "yes": code that was not found proves nothing, so a missing signal is no answer.
 */
export interface PlaybookSignal {
  /** A playbook trait or checklist id, from @luaflow/playbook. */
  itemId: string;
  evidence: string;
}

const RANDOM_CALLS = ['random', 'NextNumber', 'NextInteger'];
const RANDOM_WORDS =
  /^(eggs?|crates?|chests?|spins?|rolls?|hatch(es|ing)?|gacha|loot ?box(es)?|summons?|rarity|rarities|drop ?chance|weights?)$/i;
const RANDOM_NAMES = /(hatch|gacha|lootbox|rarity|spinwheel|rollitem|openegg|opencrate)/i;
const PROGRESSION_WORDS = /^(rebirths?|prestiges?|levels?|xp|exp|experience|ascensions?)$/i;
const SAVE_CALLS = ['GetDataStore', 'GetOrderedDataStore', 'LoadProfileAsync', 'StartSessionAsync'];
const SELL_CALLS = ['PromptProductPurchase', 'PromptGamePassPurchase', 'PromptPurchase'];

const at = (script: AnalyzedScript, token: Token | undefined) =>
  `${script.script.path} line ${token?.line ?? 1}`;

function firstWord(script: AnalyzedScript, test: (value: string) => boolean): Token | undefined {
  return script.tokens.find(
    (token) => (token.kind === 'name' || token.kind === 'string') && test(token.value),
  );
}

function firstCall(script: AnalyzedScript, names: string[]) {
  for (const name of names) {
    const call = findCalls(script.tokens, name)[0];
    if (call) return { name, token: script.tokens[call.index] };
  }
  return null;
}

/**
 * What the code says about the playbook's game questions: whether it sells items, has random
 * rewards, or saves long progression. One signal per question, from the first script that shows it.
 */
export function findPlaybookSignals(scripts: AnalyzedScript[]): PlaybookSignal[] {
  const found = new Map<string, string>();
  const saves = scripts.some((script) => firstCall(script, SAVE_CALLS) !== null);
  for (const script of scripts) {
    if (!found.has('sells-items')) {
      const call = firstCall(script, SELL_CALLS);
      if (call) found.set('sells-items', `Calls ${call.name} in ${at(script, call.token)}`);
    }
    if (!found.has('random-items')) {
      const random = firstCall(script, RANDOM_CALLS);
      const word = firstWord(script, (v) => RANDOM_WORDS.test(v) || RANDOM_NAMES.test(v));
      if (random && word) {
        found.set(
          'random-items',
          `Rolls with ${random.name} next to "${word.value.slice(0, 30)}" in ${at(script, word)}`,
        );
      }
    }
    if (!found.has('long-progression') && saves) {
      const word = firstWord(script, (v) => PROGRESSION_WORDS.test(v));
      if (word) {
        found.set(
          'long-progression',
          `Tracks "${word.value.slice(0, 30)}" in ${at(script, word)}, and the place saves player data`,
        );
      }
    }
  }
  return [...found].map(([itemId, evidence]) => ({ itemId, evidence: evidence.slice(0, 300) }));
}
