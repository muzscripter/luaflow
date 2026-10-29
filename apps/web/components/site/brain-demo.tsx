'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Brain, ChevronRight } from 'lucide-react';
import { DemoDataBadge } from '@/components/states/demo-data-badge';
import { cn } from '@/lib/cn';

export const BRAIN_STEPS = [
  {
    label: 'Daily summary',
    title: 'Your studio, before the standup.',
    body: 'Harbor Tycoon had 12,400 daily players, up 8% from the previous day. Day 1 retention is steady at 24%. Crash rate needs a closer look.',
    detail: 'Read together: players · retention · stability · releases',
    metric: '12,400',
    caption: 'Daily active users · +8% day over day',
  },
  {
    label: 'Unusual change',
    title: 'More players. More crashes.',
    body: 'Crash rate moved from 0.4% to 1.1% after the v1.8 release. That is a 0.7 percentage point increase. A change worth investigating, even while player counts rise.',
    detail: 'Compare: stability trend → release timeline',
    metric: '1.1%',
    caption: 'Crash rate · previously 0.4%',
  },
  {
    label: 'Possible causes',
    title: 'Start with what changed.',
    body: 'The release timing makes v1.8 a useful starting point, but does not prove it caused the crashes. Check the new shop scripts and device-level performance. A different player mix could also explain the change.',
    detail: 'Investigate: release notes → code review findings → performance',
    metric: 'v1.8',
    caption: 'A clue to investigate · not a confirmed cause',
  },
  {
    label: 'Recommended actions',
    title: 'Turn a question into the next task.',
    body: 'Review the v1.8 changes, run a code review, and assign a stability investigation before expanding the campaign. Compare the next readings after a fix. Your team decides what to change.',
    detail: 'Next: code review → assigned task → release → measure again',
    metric: '3 steps',
    caption: 'Review changes · review scripts · compare readings',
  },
] as const;

export function BrainDemo() {
  const [step, setStep] = useState(0);
  const selected = BRAIN_STEPS[step]!;
  return (
    <section
      id="brain"
      aria-labelledby="brain-title"
      className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-24 sm:px-6 md:py-28"
    >
      <div className="mb-8 max-w-2xl">
        <p className="t-eyebrow">Intelligence / Brain</p>
        <h2 id="brain-title" className="t-hero-2 mt-3">
          From what happened to what’s next.
        </h2>
        <p className="t-lead mt-4">
          Brain brings the signals together. Your analytics, code reviews, campaigns and release
          plans still have their own place.
        </p>
      </div>
      <div className="site-bezel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:px-6">
          <span className="flex items-center gap-2 text-sm font-medium">
            <Brain className="size-4 text-brand" aria-hidden /> Brain / Harbor Tycoon
          </span>
          <DemoDataBadge />
        </div>
        <div className="grid md:grid-cols-[220px_minmax(0,1fr)]">
          <div
            aria-label="Explore the Brain demo"
            className="grid grid-cols-2 gap-2 border-b border-line p-3 md:grid-cols-1 md:content-start md:border-r md:border-b-0"
          >
            {BRAIN_STEPS.map((item, index) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={step === index}
                aria-controls="brain-answer"
                onClick={() => setStep(index)}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand',
                  step === index
                    ? 'bg-surface-2 text-fg'
                    : 'text-fg-3 hover:bg-surface hover:text-fg',
                )}
              >
                <span className="font-mono text-xs text-fg-3">0{index + 1}</span>
                {item.label}
              </button>
            ))}
          </div>
          <div
            id="brain-answer"
            aria-live="polite"
            aria-atomic="true"
            className="min-w-0 p-5 sm:p-8"
          >
            <p className="text-xs text-fg-3">
              Interactive concept preview · fictional studio · no live game connected
            </p>
            <div className="my-6 rounded-lg bg-surface p-5 hairline">
              <p className="text-3xl font-semibold tracking-tight">{selected.metric}</p>
              <p className="mt-2 text-sm text-fg-3">{selected.caption}</p>
            </div>
            <h3 className="text-xl font-medium">{selected.title}</h3>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-fg-2">{selected.body}</p>
            <p className="mt-5 border-t border-line pt-4 text-xs leading-6 text-fg-3">
              {selected.detail}
            </p>
            <button
              type="button"
              onClick={() => setStep((step + 1) % BRAIN_STEPS.length)}
              className="mt-5 inline-flex items-center gap-2 rounded-md text-sm text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {step === BRAIN_STEPS.length - 1 ? 'Back to summary' : 'Explore next step'}
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
      <div className="mt-10 grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <h3 className="text-xl font-medium">How it gets better</h3>
        <div className="space-y-4 text-sm leading-7 text-fg-3">
          <p>
            Connect an experience and shipLua has something real to read. As more readings and
            release notes arrive, you can compare changes over time instead of guessing from a
            single day.
          </p>
          <p>
            Keep tasks and event plans alongside those readings so your team can check what happened
            after an update. Better context makes the next investigation more useful. Automatic
            learning from outcomes is a future research goal.
          </p>
          <Link href="/research" className="inline-flex items-center gap-2 text-fg hover:underline">
            Inside the Intelligence Lab <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
