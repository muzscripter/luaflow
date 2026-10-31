'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getLaunchCountdown, LAUNCH_DATE, LAUNCH_LABEL } from '@/lib/launch';

/** One line: the launch date and the time left, with a link to the roadmap. */
export function LaunchCountdown() {
  // A stable first render keeps server HTML and hydration identical, even across a second boundary.
  const [remaining, setRemaining] = useState<ReturnType<typeof getLaunchCountdown> | null>(null);

  useEffect(() => {
    const update = () => {
      const next = getLaunchCountdown(Date.now());
      setRemaining(next);
      return next.launched;
    };
    if (update()) return;
    const timer = window.setInterval(() => {
      if (update()) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pad = (value: number) => String(value).padStart(2, '0');

  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-2 text-sm text-fg-2">
      <span>
        {remaining?.launched ? 'Launched' : 'Launching'}{' '}
        <time dateTime={LAUNCH_DATE} className="font-medium text-fg">
          {LAUNCH_LABEL}
        </time>
      </span>
      {remaining && !remaining.launched ? (
        <span role="timer" aria-label="Time until launch" className="font-mono tabular-nums">
          · {remaining.days}d {pad(remaining.hours)}h {pad(remaining.minutes)}m
        </span>
      ) : null}
      <Link href="/roadmap" className="hidden text-accent hover:text-fg sm:inline">
        Roadmap
      </Link>
    </p>
  );
}
