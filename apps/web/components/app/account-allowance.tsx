'use client';

import type { GameAllowanceDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';

export function useStudioAllowance() {
  return useQuery({
    queryKey: ['account', 'studio-allowance'],
    queryFn: () => apiFetch<GameAllowanceDto>('/orgs/allowance'),
    refetchOnWindowFocus: true,
  });
}

export function useGameAllowance(orgId: string) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', 'allowance'],
    queryFn: () => apiFetch<GameAllowanceDto>(`/orgs/${orgId}/projects/allowance`),
    refetchOnWindowFocus: true,
  });
}

export function AllowanceCount({
  data,
  kind,
}: {
  data: GameAllowanceDto | undefined;
  kind: 'studios' | 'games';
}) {
  if (!data) return null;
  return (
    <p className="mt-2 text-xs text-fg-3">
      {data.limit === null ? `${data.used} ${kind}` : `${data.used} of ${data.limit} ${kind}`} ·{' '}
      {data.planName}
      {kind === 'studios' ? ' · owned by you' : ' · across the owner’s studios'}
    </p>
  );
}

export function UpgradeButton({ label = 'Upgrade to add more' }: { label?: string }) {
  return (
    <Button asChild size="sm" variant="secondary">
      <Link href="/pricing">
        <LockKeyhole aria-hidden />
        {label}
      </Link>
    </Button>
  );
}

export function LockedSlotCard() {
  return (
    <Link
      href="/pricing"
      className="flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong p-5 text-sm text-fg-3 transition-colors hover:border-accent hover:bg-surface hover:text-fg"
    >
      <LockKeyhole aria-hidden className="size-5" />
      <span>Upgrade to add more</span>
    </Link>
  );
}
