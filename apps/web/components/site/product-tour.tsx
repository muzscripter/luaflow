'use client';

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * "What shipLua does" in one place: a tab per area, each with a sentence and a real or labelled
 * sample screen. Panels are rendered on the server and only shown or hidden here.
 */

export type TourStatus = 'Available' | 'In development' | 'Planned';

export interface TourTab {
  id: string;
  label: string;
  status: TourStatus;
  title: string;
  body: string;
  note?: string;
  panel: ReactNode;
}

const STATUS_DOT: Record<TourStatus, string> = {
  Available: 'bg-ok',
  'In development': 'bg-[#6f8dff]',
  Planned: 'bg-fg-4',
};

export function ProductTour({ tabs }: { tabs: TourTab[] }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs[active];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step || tabs.length === 0) return;
    event.preventDefault();
    const next = (active + step + tabs.length) % tabs.length;
    setActive(next);
    buttons.current[next]?.focus();
  };

  if (!current) return null;

  return (
    <div>
      <div
        role="tablist"
        aria-label="What shipLua does"
        onKeyDown={onKeyDown}
        className="mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-white/[0.03] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            id={`${base}-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={index === active}
            aria-controls={`${base}-panel-${tab.id}`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            className={cn(
              'flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm whitespace-nowrap transition-colors',
              'focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none',
              index === active
                ? 'bg-white/[0.09] text-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]'
                : 'text-fg-3 hover:text-fg-2',
            )}
          >
            <span aria-hidden className={cn('size-1.5 rounded-full', STATUS_DOT[tab.status])} />
            {tab.label}
          </button>
        ))}
      </div>

      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          id={`${base}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${base}-tab-${tab.id}`}
          hidden={index !== active}
          className="motion-safe:animate-fade-up"
        >
          <div className="mx-auto mt-10 max-w-2xl text-center">
            <h3 className="text-2xl font-semibold tracking-[-0.03em] text-fg md:text-[1.75rem]">
              {tab.title}
            </h3>
            <p className="mt-3 text-[15px] leading-7 text-fg-3">{tab.body}</p>
            <p className="mt-2 text-xs text-fg-4">{tab.status}</p>
          </div>
          <div className="site-bezel mt-8">
            <div className="site-bezel-inner">{tab.panel}</div>
          </div>
          {tab.note ? <p className="mt-3 text-center text-xs text-fg-3">{tab.note}</p> : null}
        </div>
      ))}
    </div>
  );
}
