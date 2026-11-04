'use client';

import type { Familiarity } from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useMemberLayout, useUpdateLayout } from '@/lib/member-layout';

export const FAMILIARITY: Record<Familiarity, { label: string; detail: string }> = {
  new: {
    label: 'New to it',
    detail: 'Plain words, a short “why it matters” under each number, roomy layout.',
  },
  some: {
    label: 'I know the basics',
    detail: 'Plain words with the Roblox name on hover. The default.',
  },
  pro: {
    label: 'I live in it',
    detail: 'Roblox’s own metric names (D1, PCR, ARPPU), compact layout.',
  },
};

/**
 * How familiar the member is with Roblox analytics, asked once as a setup step. The answer sets
 * plain or technical words, how much each number explains itself and the layout density.
 * Changeable any time in Settings.
 */
export function FamiliarityButtons() {
  const { org, csrfToken } = useOrg();
  const update = useUpdateLayout(org.id, csrfToken);
  return (
    <div
      role="group"
      aria-label="How familiar are you with Roblox analytics?"
      className="flex flex-wrap gap-1.5"
    >
      {(Object.keys(FAMILIARITY) as Familiarity[]).map((level) => (
        <Button
          key={level}
          size="sm"
          variant="secondary"
          title={FAMILIARITY[level].detail}
          disabled={update.isPending}
          onClick={() =>
            update.mutate({
              familiarity: level,
              ...(level === 'pro' ? { density: 'compact' as const } : {}),
            })
          }
        >
          {FAMILIARITY[level].label}
        </Button>
      ))}
    </div>
  );
}

/** The member's familiarity, or 'some' (the default) while unknown or skipped. */
export function useFamiliarity(): Familiarity {
  const { org } = useOrg();
  return useMemberLayout(org.id).data?.familiarity ?? 'some';
}
