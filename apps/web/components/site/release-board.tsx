import { DemoDataBadge } from '@/components/states/demo-data-badge';
import { cn } from '@/lib/cn';

/* A sample release board: one update, its tasks by status, owners, due dates and blockers. */

type Priority = 'urgent' | 'high' | 'normal';

interface Card {
  title: string;
  who: string;
  due: string;
  label: string;
  priority: Priority;
  blockedBy?: string;
}

const COLUMNS: { name: string; cards: Card[] }[] = [
  {
    name: 'To do',
    cards: [
      {
        title: 'Test the update on mobile',
        who: 'QA',
        due: 'Thu',
        label: 'Testing',
        priority: 'high',
        blockedBy: 'Wire the event shop UI',
      },
      {
        title: 'Schedule the Halloween event',
        who: 'AI',
        due: 'Thu',
        label: 'LiveOps',
        priority: 'normal',
      },
    ],
  },
  {
    name: 'In progress',
    cards: [
      {
        title: 'Finish pet idle animations',
        who: 'AS',
        due: 'Wed',
        label: 'Animation',
        priority: 'high',
      },
      {
        title: 'Wire the event shop UI',
        who: 'JR',
        due: 'Wed',
        label: 'UI',
        priority: 'urgent',
        blockedBy: 'Finish pet idle animations',
      },
    ],
  },
  {
    name: 'Review',
    cards: [
      {
        title: 'Bump Wally packages and rebuild with Rojo',
        who: 'MK',
        due: 'Tue',
        label: 'Build',
        priority: 'normal',
      },
    ],
  },
  {
    name: 'Done',
    cards: [
      {
        title: 'Import Halloween assets as models',
        who: 'JR',
        due: 'Mon',
        label: 'Assets',
        priority: 'high',
      },
    ],
  },
];

const PRIORITY: Record<Priority, string> = {
  urgent: 'bg-danger',
  high: 'bg-status-warn',
  normal: 'bg-fg-4',
};

function TaskCard({ card, done }: { card: Card; done: boolean }) {
  return (
    <li className="rounded-md bg-bg p-2.5 hairline">
      <p className={cn('text-[13px] leading-5', done ? 'text-fg-3 line-through' : 'text-fg')}>
        {card.title}
      </p>
      {card.blockedBy ? (
        <p className="mt-1 text-2xs leading-4 text-status-warn">Blocked by {card.blockedBy}</p>
      ) : null}
      <div className="mt-2 flex items-center gap-2 text-2xs text-fg-3">
        <span aria-hidden className={cn('size-1.5 rounded-full', PRIORITY[card.priority])} />
        <span className="sr-only">{card.priority} priority</span>
        <span className="truncate">{card.label}</span>
        <span className="ml-auto font-mono">{card.due}</span>
        <span
          aria-label={`Assigned to ${card.who}`}
          className="flex size-5 items-center justify-center rounded-full bg-surface-3 text-[10px] font-medium text-fg-2"
        >
          {card.who}
        </span>
      </div>
    </li>
  );
}

export function ReleaseBoard() {
  const total = COLUMNS.reduce((sum, column) => sum + column.cards.length, 0);
  return (
    <figure
      aria-label="Sample update board for a Halloween update"
      className="overflow-hidden rounded-xl bg-surface hairline"
    >
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <span className="text-[13px] text-fg">Update 42 · Halloween</span>
        <span className="text-2xs text-fg-3">Update Fri 30 Oct</span>
        <span className="text-2xs text-fg-3">{total} of 14 tasks shown</span>
        <span className="ml-auto">
          <DemoDataBadge />
        </span>
      </figcaption>
      <div className="scrollbar-thin relative overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-4 gap-3 p-3">
          {COLUMNS.map((column) => (
            <section key={column.name} className="min-w-0">
              <h4 className="flex items-center justify-between px-1 pb-2 text-xs text-fg-2">
                {column.name}
                <span className="font-mono text-2xs text-fg-4">{column.cards.length}</span>
              </h4>
              <ul className="space-y-2">
                {column.cards.map((card) => (
                  <TaskCard key={card.title} card={card} done={column.name === 'Done'} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <p className="border-t border-line px-4 py-2.5 text-xs text-fg-2">
        Critical path: animations, then the shop UI, then mobile testing. The agent drafted the
        event to start with the update; it waits for your approval.
      </p>
    </figure>
  );
}
