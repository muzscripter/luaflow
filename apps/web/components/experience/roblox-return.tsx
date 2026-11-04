'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useOrg } from '@/components/app/org-context';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { accessHeadline } from '@/lib/connection-wording';
import { connectionErrorMessage } from '@/lib/roblox-oauth';
import { useAnalyticsRow } from './section';

/** How long to keep asking after Roblox sends the person back, while discovery runs. */
const WATCH_MS = 90_000;
const EVERY_MS = 3_000;

/**
 * Back from Roblox's sign-in on this game: reads `?connected` / `?connection_error` once, then
 * refetches everything about the studio every few seconds until this game's access settles, so
 * the dashboard and Settings update together without a page refresh.
 */
export function RobloxReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { org } = useOrg();
  const queryClient = useQueryClient();
  const { row } = useAnalyticsRow();
  const connected = params.get('connected');
  const failed = params.get('connection_error');
  const started = useRef<number | null>(null);
  const settled = row?.state === 'connected';

  useEffect(() => {
    if (!connected || failed || settled) return;
    started.current ??= Date.now();
    const refetch = () => void queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
    refetch();
    const timer = window.setInterval(() => {
      if (Date.now() - (started.current ?? 0) > WATCH_MS) {
        window.clearInterval(timer);
        return;
      }
      refetch();
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [connected, failed, settled, org.id, queryClient]);

  useEffect(() => {
    // Once connected, read the numbers too, so Game home is filled by the time they go there.
    if (connected && settled) void queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
  }, [connected, settled, org.id, queryClient]);

  if (!connected && !failed) return null;
  const dismiss = (
    <Button size="sm" variant="ghost" onClick={() => router.replace(pathname, { scroll: false })}>
      Dismiss
    </Button>
  );
  if (failed) {
    return (
      <ErrorState
        title={
          failed === 'no_universes' ? 'No game was ticked on Roblox' : 'Roblox was not connected'
        }
        action={dismiss}
      >
        {connectionErrorMessage(failed)}
      </ErrorState>
    );
  }
  const checking =
    !row ||
    row.state === 'not_checked' ||
    (!settled && started.current !== null && Date.now() - started.current < 15_000);
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-lg bg-ok/[0.06] px-3 py-2.5 text-sm ring-1 ring-ok/25"
    >
      {settled ? (
        <CheckCircle2 aria-hidden className="size-4 shrink-0 text-ok" />
      ) : (
        <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-fg-2" />
      )}
      <p className="flex-1 text-fg">
        {settled
          ? 'Roblox is connected. Your numbers are on their way to Game home.'
          : checking
            ? 'Back from Roblox. Checking what it lets shipLua read…'
            : accessHeadline(row)}
      </p>
      {dismiss}
    </div>
  );
}
