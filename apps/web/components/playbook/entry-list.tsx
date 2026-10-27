import type { PlaybookEntry } from '@luaflow/playbook';
import { Tag } from '@/components/ui/misc';

/** Plain names for the Roblox metrics an idea moves. */
export const LEVER_LABEL: Record<string, string> = {
  DailyActiveUsers: 'Daily players',
  ForwardD1Retention: 'Day 1 retention',
  ForwardD7Retention: 'Day 7 retention',
  ForwardD30Retention: 'Day 30 retention',
  AverageSessionLengthMinutes: 'Session length',
  AveragePlayTimeMinutesPerDAU: 'Playtime per player',
  ClientCrashRate15m: 'Crash rate',
  DailyRevenue: 'Revenue',
  PayingUsersCVR: 'Payer conversion',
  PeakConcurrentPlayers: 'Peak players',
};

/** A chapter's ideas, laid out like the rule reference: one anchored row each. */
export function PlaybookEntryList({ entries }: { entries: readonly PlaybookEntry[] }) {
  return (
    <ul className="mt-10 divide-y divide-line border-y border-line">
      {entries.map((entry) => (
        <li key={entry.id} id={entry.id} className="scroll-mt-20 py-6">
          <h2 className="text-base font-medium text-fg">{entry.title}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-fg-2">{entry.summary}</p>
          {entry.actions.length > 0 ? (
            <>
              <p className="mt-4 text-2xs font-medium text-fg-3">Try</p>
              <ul className="mt-1.5 max-w-3xl list-disc space-y-1 pl-5 text-sm leading-6 text-fg-2 marker:text-fg-3">
                {entry.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
            </>
          ) : null}
          {entry.avoid?.length ? (
            <>
              <p className="mt-4 text-2xs font-medium text-fg-3">Avoid</p>
              <ul className="mt-1.5 max-w-3xl list-disc space-y-1 pl-5 text-sm leading-6 text-fg-2 marker:text-fg-3">
                {entry.avoid.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          ) : null}
          {entry.example ? (
            <p className="mt-4 max-w-3xl text-sm leading-6 text-fg-3">
              <span className="text-fg-2">Seen in: </span>
              {entry.example}
            </p>
          ) : null}
          {entry.verify ? (
            <p className="mt-4 max-w-3xl rounded-md border border-warn/30 bg-warn/[0.06] px-3 py-2 text-sm leading-6 text-fg-2">
              <span className="font-medium text-warn">Check first: </span>
              {entry.verify}
            </p>
          ) : null}
          {entry.levers.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="text-2xs text-fg-3">Moves</span>
              {entry.levers.map((lever) => (
                <Tag key={lever}>{LEVER_LABEL[lever] ?? lever}</Tag>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
