'use client';

import type { Familiarity } from '@luaflow/contracts';
import { GraduationCap } from 'lucide-react';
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
 * One skippable question on Home: how familiar the member is with Roblox analytics. The answer
 * sets plain or technical words, how much each number explains itself and the layout density.
 * Changeable any time in Settings.
 */
export function FamiliarityCard() {
  const { org, csrfToken } = useOrg();
  const layout = useMemberLayout(org.id);
  const update = useUpdateLayout(org.id, csrfToken);
  if (!layout.data || layout.data.familiarityAsked) return null;
  const pick = (familiarity: Familiarity | null) =>
    update.mutate({
      familiarity,
      ...(familiarity === 'pro' ? { density: 'compact' as const } : {}),
    });
  return (
    <section
      aria-labelledby="familiarity-title"
      className="rounded-lg bg-surface p-4 hairline shadow-panel"
    >
      <h2 id="familiarity-title" className="flex items-center gap-2 text-sm font-medium text-fg">
        <GraduationCap aria-hidden className="size-4 text-fg-3" />
        How familiar are you with Roblox analytics?
      </h2>
      <p className="mt-1 text-xs text-fg-3">
        shipLua will match its words and detail to you. You can change this in Settings.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {(Object.keys(FAMILIARITY) as Familiarity[]).map((level) => (
          <button
            key={level}
            type="button"
            disabled={update.isPending}
            onClick={() => pick(level)}
            className="flex flex-col items-start justify-start rounded-md p-3 text-left hairline hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <span className="block text-sm font-medium text-fg">{FAMILIARITY[level].label}</span>
            <span className="mt-0.5 block text-xs text-fg-3">{FAMILIARITY[level].detail}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => pick(null)} disabled={update.isPending}>
          Skip
        </Button>
      </div>
    </section>
  );
}

/** The member's familiarity, or 'some' (the default) while unknown or skipped. */
export function useFamiliarity(): Familiarity {
  const { org } = useOrg();
  return useMemberLayout(org.id).data?.familiarity ?? 'some';
}
