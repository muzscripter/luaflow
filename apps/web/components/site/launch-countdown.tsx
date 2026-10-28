'use client';

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getLaunchCountdown, LAUNCH_DATE, LAUNCH_LABEL } from '@/lib/launch';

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

  return (
    <div className="mt-8 max-w-xl border-y border-line py-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-fg-2">
          {remaining?.launched ? 'Launched' : 'Launching'}{' '}
          <time dateTime={LAUNCH_DATE} className="font-medium text-fg">
            {LAUNCH_LABEL}
          </time>
          <span className="ml-1 text-xs text-fg-3">00:00 UTC</span>
        </p>
        <Link href="/roadmap" className="inline-flex items-center gap-1 text-accent hover:text-fg">
          Roadmap <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <div role="timer" aria-label="Time until launch" aria-live="off" className="mt-4">
        {remaining?.launched ? (
          <p className="flex min-h-14 items-center text-lg font-medium text-accent">
            Welcome to shipLua.
          </p>
        ) : (
          <dl className="grid grid-cols-4 gap-3">
            {(['days', 'hours', 'minutes', 'seconds'] as const).map((unit) => (
              <div key={unit} className="min-w-0">
                <dt className="text-xs text-fg-3 capitalize">{unit}</dt>
                <dd className="mt-1 font-mono text-2xl text-fg tabular-nums">
                  {remaining ? String(remaining[unit]).padStart(2, '0') : '--'}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
