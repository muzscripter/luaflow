'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { DashCard } from './card';
import { InlineEmpty } from './empty';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from './skeleton';
import type { DashState } from './state';
import { StatusLivePill, type StatusLiveTone } from './status-live-pill';

export interface BrainBriefingAction {
  id: string;
  label: string;
  href?: string;
  onClick?: () => void;
  /** Visual weight; first action defaults to primary when omitted. */
  variant?: 'primary' | 'secondary' | 'ghost';
}

export interface BrainBriefingCardProps {
  headline: ReactNode;
  explanation?: ReactNode;
  /** Up to three next steps. Extra entries are ignored. */
  actions?: readonly BrainBriefingAction[];
  /** Linked chart or metric strip — pass a TrendChartCard or chart slot. */
  chart?: ReactNode;
  status?: { label: string; tone?: StatusLiveTone; pulse?: boolean; detail?: ReactNode };
  state?: DashState;
  stateTitle?: string;
  stateDetail?: ReactNode;
  stateAction?: ReactNode;
  /** Shown under the chart when ready, e.g. the game's top Playbook ideas. */
  footer?: ReactNode;
  className?: string;
}

/**
 * Brain briefing panel: headline, short explanation, up to three actions, optional linked chart.
 * Content must come from real briefing/insights — never invent studio or competitor names.
 */
export function BrainBriefingCard({
  headline,
  explanation,
  actions = [],
  chart,
  status,
  state = 'ready',
  stateTitle = 'No briefing yet',
  stateDetail,
  stateAction,
  footer,
  className,
}: BrainBriefingCardProps) {
  const shown = actions.slice(0, 3);
  return (
    <DashCard
      title="Brain briefing"
      description="What needs attention, from shipLua"
      actions={
        status ? (
          <StatusLivePill
            label={status.label}
            tone={status.tone}
            pulse={status.pulse}
            detail={status.detail}
          />
        ) : undefined
      }
      className={cn('overflow-hidden', className)}
      bodyClassName="space-y-4"
    >
      {state === 'loading' ? (
        <LoadingRegion label="Loading briefing" className="space-y-3">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton lines={3} />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-24" />
          </div>
        </LoadingRegion>
      ) : state !== 'ready' ? (
        <InlineEmpty
          title={stateTitle}
          detail={stateDetail}
          action={stateAction}
          tone={state === 'error' ? 'danger' : 'neutral'}
        />
      ) : (
        <>
          <div className="min-w-0">
            <h3 className="text-base font-semibold tracking-[-0.015em] text-fg">{headline}</h3>
            {explanation ? (
              <p className="mt-1.5 text-sm leading-6 text-fg-2">{explanation}</p>
            ) : null}
          </div>
          {shown.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {shown.map((action, index) => {
                const variant = action.variant ?? (index === 0 ? 'primary' : 'secondary');
                return (
                  <li key={action.id}>
                    {action.href ? (
                      <Button asChild variant={variant} size="sm">
                        <Link href={action.href}>{action.label}</Link>
                      </Button>
                    ) : (
                      <Button variant={variant} size="sm" onClick={action.onClick}>
                        {action.label}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {chart ? <div className="min-w-0 border-t border-line pt-4">{chart}</div> : null}
          {footer}
        </>
      )}
    </DashCard>
  );
}
