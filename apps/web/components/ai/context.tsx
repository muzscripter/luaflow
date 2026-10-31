'use client';

import type { ConversationUsageDto } from '@luaflow/contracts';
import { Popover } from 'radix-ui';
import { cn } from '@/lib/cn';
import { formatTokens } from '@/lib/conversations';
import { UsageRing } from './usage-ring';

/*
 * How full the model's context window was on the last answer, with the provider's token counts,
 * and the studio's daily allowance kept apart. After the Context pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0). Every number is one the provider or the server
 * reported; when a number is unknown the popover says so instead of estimating it.
 */
export function ContextUsage({
  usage,
  demo,
  className,
}: {
  usage: ConversationUsageDto;
  demo: boolean;
  className?: string;
}) {
  const last = usage.lastPromptTokens;
  const share =
    last !== null && usage.contextWindow ? Math.min(last / usage.contextWindow, 1) : null;
  const percent = share === null ? null : share < 0.01 ? '<1' : String(Math.round(share * 100));
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-2xs text-fg-3 tabular-nums hover:bg-surface-2 hover:text-fg-2',
          className,
        )}
        aria-label="Context and usage"
      >
        <svg viewBox="0 0 16 16" className="size-3.5 -rotate-90" aria-hidden>
          <circle
            cx="8"
            cy="8"
            r={radius}
            fill="none"
            stroke="var(--color-line-strong)"
            strokeWidth="2"
          />
          {share !== null ? (
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="none"
              stroke="var(--color-fg-2)"
              strokeWidth="2"
              strokeDasharray={`${share * circumference} ${circumference}`}
            />
          ) : null}
        </svg>
        {percent !== null ? `${percent}%` : 'Context'}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-72 rounded-lg bg-surface-2 p-3 text-xs shadow-pop data-[state=open]:animate-fade-up"
        >
          <p className="font-medium text-fg">Context window</p>
          {demo || usage.isMock ? (
            <p className="mt-1 text-fg-3">
              The demo model has no context window and reports no tokens.
            </p>
          ) : (
            <>
              {share !== null ? (
                <div className="mt-2">
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-surface-3"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(share * 100)}
                    aria-label="Context window used by the last answer"
                  >
                    <div
                      className={cn(
                        'h-full rounded-full',
                        share >= 0.9 ? 'bg-danger' : share >= 0.7 ? 'bg-status-warn' : 'bg-brand',
                      )}
                      style={{ width: `${Math.max(share * 100, 1)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-2xs text-fg-3 tabular-nums">
                    {percent}% of the window on the last answer
                  </p>
                </div>
              ) : null}
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-fg-3 tabular-nums">
                <dt>Model</dt>
                <dd className="font-mono text-fg-2">
                  {usage.nextModel ?? usage.model ?? 'Default'}
                </dd>
                <dt>Last answer&apos;s largest prompt</dt>
                <dd className="text-fg-2">{last !== null ? formatTokens(last) : 'Not yet'}</dd>
                <dt>Window</dt>
                <dd className="text-fg-2">
                  {usage.contextWindow ? formatTokens(usage.contextWindow) : 'Not published'}
                </dd>
                <dt>This conversation, in</dt>
                <dd className="text-fg-2">{formatTokens(usage.inputTokens)}</dd>
                <dt>This conversation, out</dt>
                <dd className="text-fg-2">{formatTokens(usage.outputTokens)}</dd>
              </dl>
            </>
          )}
          <p className="mt-2 text-2xs text-fg-4">Token counts are what the AI provider reported.</p>
          <div className="mt-3 border-t border-line pt-3">
            <p className="font-medium text-fg">Studio allowance</p>
            <p className="mt-1 text-fg-3">
              Shared by every member and agent, and separate from the context window.
            </p>
            <UsageRing
              used={usage.runsToday}
              limit={usage.runsPerDay}
              unit="AI runs"
              period="today"
              className="mt-2"
            />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
