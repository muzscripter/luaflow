import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';

/* A sample two-week LiveOps calendar and an AI-drafted event proposal. */

const DAYS = Array.from({ length: 14 }, (_, i) => {
  // 26 Oct 2026 is a Monday.
  const date = new Date(Date.UTC(2026, 9, 26 + i));
  return {
    day: date.getUTCDate(),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()] ?? '',
    weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6,
  };
});

const TODAY = 1;

const LANES: {
  name: string;
  kind: string;
  bars: { start: number; span: number; tone: 'event' | 'release' | 'rotation' }[];
}[] = [
  { name: 'Combat Update', kind: 'Release', bars: [{ start: 4, span: 1, tone: 'release' }] },
  { name: 'Halloween Haunt', kind: 'Event', bars: [{ start: 3, span: 5, tone: 'event' }] },
  {
    name: 'Shop rotation',
    kind: 'Weekly',
    bars: [
      { start: 0, span: 7, tone: 'rotation' },
      { start: 7, span: 7, tone: 'rotation' },
    ],
  },
  { name: 'Double XP weekend', kind: 'Event', bars: [{ start: 12, span: 2, tone: 'event' }] },
];

const TONE = {
  event: 'bg-fg',
  release: 'bg-warn',
  rotation: 'bg-fg-4',
};

const PROPOSAL = [
  ['Goal', 'Lift weekend sessions per player by 10% against the last 4 weekends'],
  ['Timing', 'Thu 29 Oct 18:00 to Mon 2 Nov 04:00 UTC'],
  ['Mechanic', 'Nightly haunted dock with a 3-stage collection quest'],
  ['Rewards', 'Lantern skin, 2 limited trails, quest XP'],
  ['Tasks', '7 tasks across build, scripting and UI; 2 people'],
  ['Risks', 'Overlaps the Combat Update by one day'],
];

export function LiveOpsPlan() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <figure
        aria-label="Sample LiveOps calendar for two weeks"
        className="overflow-hidden rounded-xl bg-surface hairline"
      >
        <figcaption className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <span className="text-[13px] text-fg">Harbor Tycoon, 26 Oct to 8 Nov</span>
          <DemoDataBadge />
        </figcaption>
        <div className="scrollbar-thin relative overflow-x-auto">
          <div className="min-w-[600px] py-2">
            <div className="grid grid-cols-[148px_minmax(0,1fr)] items-end px-4 pb-2">
              <span className="text-2xs text-fg-3">Item</span>
              <div className="grid grid-cols-14 text-center">
                {DAYS.map((d, i) => (
                  <div
                    key={d.day}
                    className={cn(i === TODAY ? 'text-fg' : d.weekend ? 'text-fg-2' : 'text-fg-3')}
                  >
                    <p className="text-[10px] leading-3">{d.weekday}</p>
                    <p className="mt-0.5 font-mono text-xs">{d.day}</p>
                  </div>
                ))}
              </div>
            </div>
            <ul className="divide-y divide-line border-t border-line">
              {LANES.map((lane) => (
                <li
                  key={lane.name}
                  className="grid grid-cols-[148px_minmax(0,1fr)] items-center px-4"
                >
                  <span className="min-w-0 py-2.5 pr-3">
                    <span className="block truncate text-xs text-fg">{lane.name}</span>
                    <span className="block text-2xs text-fg-3">{lane.kind}</span>
                    <span className="sr-only">
                      {lane.bars
                        .map((bar) => {
                          const first = DAYS[bar.start];
                          const last = DAYS[bar.start + bar.span - 1];
                          return first && last
                            ? `${first.weekday} ${first.day} to ${last.weekday} ${last.day}`
                            : '';
                        })
                        .join(', ')}
                    </span>
                  </span>
                  <div className="grid h-full grid-cols-14 items-center">
                    {DAYS.map((d, i) => (
                      <span
                        key={d.day}
                        aria-hidden
                        className={cn(
                          'row-start-1 h-full',
                          d.weekend && 'bg-white/[0.025]',
                          i === TODAY && 'shadow-[inset_1px_0_0_var(--color-fg-4)]',
                        )}
                        style={{ gridColumn: i + 1 }}
                      />
                    ))}
                    {lane.bars.map((bar) => (
                      <span
                        key={bar.start}
                        aria-hidden
                        className={cn('row-start-1 mx-0.5 h-2 rounded-full', TONE[bar.tone])}
                        style={{ gridColumn: `${bar.start + 1} / span ${bar.span}` }}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </figure>

      <figure
        aria-label="Sample AI event proposal"
        className="overflow-hidden rounded-xl bg-surface hairline"
      >
        <figcaption className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <span className="text-[13px] text-fg">Proposal: Halloween Haunt</span>
          <span className="inline-flex items-center gap-1.5 text-2xs text-fg-3">
            <span aria-hidden className="size-1.5 rounded-full bg-fg-3" />
            Draft
          </span>
        </figcaption>
        <dl className="divide-y divide-line">
          {PROPOSAL.map(([term, detail]) => (
            <div
              key={term}
              className="grid grid-cols-[76px_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs"
            >
              <dt className="text-fg-3">{term}</dt>
              <dd className="leading-5 text-fg-2">{detail}</dd>
            </div>
          ))}
        </dl>
      </figure>
    </div>
  );
}
