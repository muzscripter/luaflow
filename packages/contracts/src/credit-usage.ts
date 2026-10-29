import type { BillingPlanId, UsageSummaryDto } from './billing.js';

export interface PlanPolicyStatusDto {
  id: BillingPlanId;
  name: string;
  model: string;
  modelName: string;
  messagesPerMonth: number;
  funnelGroupsPerGame: number;
  experimentsPerGame: number;
  winnerAnalysis: boolean;
  historyDays: number;
  brain: boolean;
  monitoring: boolean;
}

/** CSV quoted per RFC 4180; text is inert when opened in spreadsheet applications. */
export function creditUsageCsv(usage: UsageSummaryDto): string {
  const cell = (value: string | number) => {
    const text = String(value);
    return `"${(/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
  };
  const rows: (string | number)[][] = [
    ['When', 'Job', 'Model', 'Input tokens', 'Output tokens', 'Credits'],
    ...usage.events.map((event) => [
      event.createdAt,
      event.label,
      event.model,
      event.inputTokens,
      event.outputTokens,
      event.credits,
    ]),
  ];
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function creditUsageWarning(
  available: number,
  spent: number,
  included: number,
): string | null {
  if (available <= 0)
    return 'AI credits are at 100%. Only hosted AI is paused; your other tools keep working.';
  if (included > 0 && spent >= included)
    return '100% of included AI credits used. Hosted AI can use your remaining promotional or purchased credits.';
  if (included > 0 && spent >= included * 0.8)
    return '80% of included AI credits used. You can review usage or upgrade for more.';
  return null;
}
