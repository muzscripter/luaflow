'use client';

import type { LucideIcon } from 'lucide-react';
import { Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DashCard } from './card';

export interface InsightItem {
  id: string;
  icon: LucideIcon;
  text: ReactNode;
  /** Every insight has exactly one link. */
  href: string;
  linkLabel: string;
}

/**
 * Full-width Insights, at most three bullets, each with one link, plus "See full report". With
 * nothing to say it says so in one line instead of disappearing.
 */
export function InsightsCard({
  items,
  reportHref,
  quiet = 'Nothing needs you right now.',
}: {
  items: readonly InsightItem[];
  reportHref: string;
  quiet?: string;
}) {
  return (
    <DashCard
      title="Insights"
      actions={
        <Button asChild size="sm" variant="secondary">
          <Link href={reportHref}>See full report</Link>
        </Button>
      }
    >
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-[13px] text-fg-2">
          <Check aria-hidden className="size-4 text-ok" />
          {quiet}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 3).map(({ id, icon: Icon, text, href, linkLabel }) => (
            <li key={id} className="flex items-start gap-2 text-[13px] text-fg">
              <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
              <span className="min-w-0">
                {text} ·{' '}
                <Link href={href} className="text-fg-2 underline underline-offset-4 hover:text-fg">
                  {linkLabel}
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}
