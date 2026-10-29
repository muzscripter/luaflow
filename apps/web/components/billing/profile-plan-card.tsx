'use client';

import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { useBillingSummary } from '@/lib/billing';
import { formatNumber } from '@/lib/format';
import { PlanBadge, PlanSummary } from './plan-summary';

/** The studio's plan, credits and next payment, shown when hovering the profile button. */
export function ProfilePlanCard({ name, email }: { name?: string; email?: string }) {
  const { org, href, can } = useOrg();
  const canSee = can('billing.read');
  const overview = useBillingSummary(org.id, canSee);
  return (
    <div className="w-72 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-fg">{name}</p>
          <p className="truncate text-xs text-fg-3">{email}</p>
        </div>
        <Link href={href('/team/me')} className="shrink-0 text-xs text-accent hover:underline">
          Your profile
        </Link>
      </div>
      <div className="border-t border-line pt-3">
        {!canSee ? (
          <p className="text-xs text-fg-3">
            {org.name}&apos;s plan and credits are visible to its owner and admins.
          </p>
        ) : overview.data ? (
          <>
            <p className="mb-2 truncate text-2xs text-fg-3">{org.name}</p>
            <PlanSummary data={overview.data} compact />
          </>
        ) : overview.isError ? (
          <p className="text-xs text-fg-3">The plan could not be loaded.</p>
        ) : (
          <p className="text-xs text-fg-3">Loading plan…</p>
        )}
      </div>
      {canSee ? (
        <div className="flex gap-3 border-t border-line pt-3 text-xs">
          <Link href={href('/billing')} className="text-accent hover:underline">
            Plan and billing
          </Link>
          <Link href={href('/billing#gifts')} className="text-fg-2 hover:text-fg hover:underline">
            Gift a plan
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** A short plan chip and credit count for the profile menu. */
export function ProfilePlanLine() {
  const { org, can } = useOrg();
  const overview = useBillingSummary(org.id, can('billing.read'));
  if (!overview.data) return null;
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <PlanBadge
        plan={overview.data.effectivePlan}
        name={
          overview.data.plans.find((plan) => plan.id === overview.data.effectivePlan)?.name ??
          overview.data.effectivePlan
        }
      />
      <span className="text-2xs text-fg-3 tabular-nums">
        {formatNumber(overview.data.balances.total)} credits
      </span>
    </span>
  );
}
