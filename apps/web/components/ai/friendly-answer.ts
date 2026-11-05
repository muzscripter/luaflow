import type { AgentToneDto, CitedSourceDto } from '@luaflow/contracts';
import { GAME_TRAITS, PLAYBOOK_CHECKLIST } from '@luaflow/playbook';

const PLAYBOOK_REF = /\bplaybook:[a-z0-9-]{1,70}\b/g;

const CHECKLIST_ID = new Map<string, string>([
  ...GAME_TRAITS.map((trait) => [trait.id, trait.question] as const),
  ...PLAYBOOK_CHECKLIST.map((item) => [item.id, item.question] as const),
]);

/**
 * Replace raw checklist ids the model sometimes echoes (e.g. instant-spawn). A hyphenated id is
 * never an ordinary word, so it is replaced anywhere; a one-word id (multiplayer, collection) is
 * replaced only when written as code, so prose like "a multiplayer game" stays as it is.
 */
function friendlyChecklistIds(text: string): string {
  let out = text;
  for (const [id, question] of CHECKLIST_ID) {
    const escaped = id.replace(/[-]/g, '\\-');
    const re = id.includes('-')
      ? new RegExp(`\`?\\b${escaped}\\b\`?`, 'g')
      : new RegExp(`\`${escaped}\``, 'g');
    out = out.replace(re, () => `"${question}"`);
  }
  return out;
}

/**
 * Hides raw playbook:<id> and checklist item ids in member-facing answer text when we know a label.
 * Scientist keeps ids as written, so a figure can be traced; every other style hides them.
 */
export function friendlyAnswerText(
  text: string,
  sources: (CitedSourceDto | null)[] | null,
  style: AgentToneDto | null = null,
): string {
  if (style === 'SCIENTIST') return text;
  const byRef = new Map(
    (sources ?? [])
      .filter((s): s is CitedSourceDto => s !== null && s.kind === 'playbook')
      .map((s) => [s.ref, s.label]),
  );
  const withoutRefs = text.replace(PLAYBOOK_REF, (ref) => byRef.get(ref) ?? 'a checklist idea');
  return friendlyChecklistIds(withoutRefs);
}
