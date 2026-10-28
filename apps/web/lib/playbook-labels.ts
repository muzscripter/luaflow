import type { PlaybookAnswerValueDto } from '@luaflow/contracts';

/** Member-facing labels for checklist answers (stored values unchanged). */
export const PLAYBOOK_STATUS_LABEL: Record<
  PlaybookAnswerValueDto,
  { short: string; chip: 'ok' | 'warn' | 'muted' }
> = {
  YES: { short: 'Done', chip: 'ok' },
  NO: { short: 'Missing', chip: 'warn' },
  NOT_A_FIT: { short: 'N/A', chip: 'muted' },
};

export type PlaybookRowStatus = 'open' | 'done' | 'missing' | 'na';

export function playbookRowStatus(
  value: PlaybookAnswerValueDto | undefined,
): PlaybookRowStatus {
  if (value === undefined) return 'open';
  if (value === 'YES') return 'done';
  if (value === 'NOT_A_FIT') return 'na';
  return 'missing';
}

/** Yes / No / N/A for game traits; Done / Missing / N/A for checklist items. */
export function playbookAnswerOptions(trait: boolean): {
  value: PlaybookAnswerValueDto;
  label: string;
}[] {
  if (trait) {
    return [
      { value: 'YES', label: 'Yes' },
      { value: 'NO', label: 'No' },
      { value: 'NOT_A_FIT', label: 'N/A' },
    ];
  }
  return [
    { value: 'YES', label: PLAYBOOK_STATUS_LABEL.YES.short },
    { value: 'NO', label: PLAYBOOK_STATUS_LABEL.NO.short },
    { value: 'NOT_A_FIT', label: PLAYBOOK_STATUS_LABEL.NOT_A_FIT.short },
  ];
}

export function playbookAnswerLabel(
  value: PlaybookAnswerValueDto,
  trait: boolean,
): string {
  return playbookAnswerOptions(trait).find((o) => o.value === value)?.label ?? value;
}
