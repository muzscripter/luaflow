'use client';

import type { NearbyStudioPairingDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorUp, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { useOrg } from './org-context';

const POLL_MS = 8_000;
const hiddenKey = 'shiplua:studio-prompt-hidden';

function readHidden(): string[] {
  try {
    return JSON.parse(window.sessionStorage.getItem(hiddenKey) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/**
 * "Is this you?" for a Studio sign-in started from this network in the last few minutes, so the
 * member doesn't have to type the code. Yes opens the usual approve page with the code filled in;
 * the member still checks it against Studio there. Not me cancels the sign-in.
 */
export function StudioSignInPrompt() {
  const { org, can, csrfToken } = useOrg();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const allowed = can('studio.connect') && !pathname.startsWith('/app/studio');
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => setHidden(readHidden()), []);

  const nearby = useQuery({
    queryKey: ['orgs', org.id, 'studio-nearby'],
    queryFn: async () =>
      (
        await apiFetch<{ items: NearbyStudioPairingDto[] }>(
          `/orgs/${org.id}/studio/nearby-pairings`,
        )
      ).items,
    enabled: allowed,
    refetchInterval: POLL_MS,
    // A failed check is not worth an error on every page.
    retry: false,
  });
  const deny = useMutation({
    mutationFn: (userCode: string) =>
      apiFetch(`/orgs/${org.id}/studio/pairings/${userCode}/deny`, { method: 'POST', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['orgs', org.id, 'studio-nearby'] }),
  });

  const pairing = (nearby.data ?? []).find((item) => !hidden.includes(item.userCode));
  if (!allowed || !pairing) return null;

  const hide = () => {
    const next = [...hidden, pairing.userCode];
    setHidden(next);
    try {
      window.sessionStorage.setItem(hiddenKey, JSON.stringify(next));
    } catch {
      // Hidden until the page reloads.
    }
  };
  const approve = `/app/studio?code=${pairing.userCode}&org=${org.id}`;

  return (
    <div
      role="dialog"
      aria-labelledby="studio-prompt-title"
      className="fixed right-4 bottom-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-lg bg-surface p-4 text-[13px] hairline shadow-[0_8px_24px_-8px_rgb(0_0_0/0.6)] sm:right-6 sm:bottom-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-fg-2">
          <MonitorUp aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="studio-prompt-title" className="font-medium text-fg">
            Is this you signing in from Studio?
          </p>
          <p className="mt-0.5 truncate text-xs text-fg-3">
            {pairing.placeName ? `Place: ${pairing.placeName}` : 'An unnamed place'}
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          className="-m-1 rounded-md p-1 text-fg-3 hover:text-fg"
          aria-label="Hide"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <p className="mt-3 text-xs text-fg-3">Studio should show this code:</p>
      <p className="mt-1 font-mono text-lg tracking-[0.2em] text-fg">{pairing.userCode}</p>
      <div className="mt-3 flex gap-2">
        <Button asChild size="sm" variant="primary">
          <Link href={approve} onClick={hide}>
            Yes, it’s me
          </Link>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={deny.isPending}
          onClick={() => {
            hide();
            deny.mutate(pairing.userCode);
          }}
        >
          Not me
        </Button>
      </div>
    </div>
  );
}
