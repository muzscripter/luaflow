import type { AgentToneDto, CitedSourceDto } from '@luaflow/contracts';

const PLAYBOOK_REF = /\bplaybook:[a-z0-9-]{1,70}\b/g;

/**
 * Understanding and Learning hide raw playbook:<id> behind the idea title when the run cited it.
 * Professional and Scientist keep the ref if the model wrote it (citations still use titles).
 */
export function friendlyAnswerText(
  text: string,
  sources: (CitedSourceDto | null)[] | null,
  style: AgentToneDto | null | undefined,
): string {
  if (style !== 'UNDERSTANDING' && style !== 'LEARNING') return text;
  const byRef = new Map(
    (sources ?? [])
      .filter((s): s is CitedSourceDto => s !== null && s.kind === 'playbook')
      .map((s) => [s.ref, s.label]),
  );
  return text.replace(PLAYBOOK_REF, (ref) => byRef.get(ref) ?? 'playbook idea');
}
