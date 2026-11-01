'use client';

import type { CliAiStatusDto } from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { apiFetch } from '@/lib/api';

const creditKey = (orgId: string) => ['orgs', orgId, 'header-credits'] as const;

/** Uses the member-safe AI summary, so every dashboard role can see credits. */
export function CreditsMeter() {
  const { org, href, can } = useOrg();
  const summary = useQuery({
    queryKey: creditKey(org.id),
    queryFn: () => apiFetch<CliAiStatusDto>(`/orgs/${org.id}/ai-mode`),
    // Refreshed after every finished answer (lib/conversations.ts); this is the slow backstop.
    refetchInterval: 60_000,
  });
  const credits = summary.data?.credits;
  // Individual includes no shipLua AI: "0 credits left" would read as something used up.
  const ownKey =
    summary.data?.plan.id === 'FREE' &&
    credits !== undefined &&
    credits.available === 0 &&
    credits.spentThisPeriod === 0;
  const label = ownKey
    ? 'AI with your own key'
    : credits
      ? `${credits.available.toLocaleString()} credits left`
      : 'Credits unavailable';
  const title = ownKey
    ? `${summary.data?.plan.name} has no shipLua AI credits. Use your own AI key, or see plans for credits.`
    : credits
      ? `${summary.data?.plan.name}: ${credits.spentThisPeriod.toLocaleString()} credits spent. Resets ${new Date(credits.periodEnd).toLocaleDateString()}.`
      : summary.isPending
        ? 'Loading credits'
        : 'Credit balance could not be loaded';
  const meter = (
    <span className="flex flex-col gap-0.5 text-xs" title={title}>
      <span>{summary.isPending ? 'Loading credits…' : label}</span>
      {credits && !ownKey ? (
        <meter
          aria-label="AI credits available"
          min={0}
          max={Math.max(1, credits.available + credits.spentThisPeriod)}
          value={Math.max(0, credits.available)}
          className="h-1 w-full"
        />
      ) : null}
    </span>
  );
  return can('billing.read') ? (
    <Link href={href('/billing')} className="mx-2 rounded px-1 hover:bg-surface-2">
      {meter}
    </Link>
  ) : (
    <span className="mx-2">{meter}</span>
  );
}

export function CreditLimitPrompt() {
  const { org, href, can } = useOrg();
  const cache = useQueryClient();
  const [limit, setLimit] = useState<{ orgId: string; message: string } | null>(null);
  useEffect(() => {
    const onLimit = (event: Event) => {
      const detail = (event as CustomEvent<{ orgId: string; message: string }>).detail;
      if (detail.orgId !== org.id) return;
      setLimit(detail);
      void cache.invalidateQueries({ queryKey: creditKey(org.id) });
    };
    window.addEventListener('shiplua:plan-limit', onLimit);
    return () => window.removeEventListener('shiplua:plan-limit', onLimit);
  }, [org.id, cache]);
  if (limit?.orgId !== org.id) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-4 py-3 text-sm"
    >
      <span className="flex-1">{limit.message}</span>
      {can('billing.read') ? (
        <Link className="font-medium text-accent underline" href={href('/billing')}>
          Upgrade plan or add credits
        </Link>
      ) : (
        <span>Ask a workspace owner to upgrade the plan or add credits.</span>
      )}
      <button type="button" aria-label="Dismiss upgrade prompt" onClick={() => setLimit(null)}>
        Dismiss
      </button>
    </div>
  );
}
