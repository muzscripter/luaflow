'use client';

import type { AnalyticsAccessRowDto, AnalyticsAccessState } from '@luaflow/contracts';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, CircleDashed, Link2Off, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { useAnalyticsAccess } from '@/lib/insights';
import { useLeavingForRedirect } from '@/lib/oauth-redirect';
import { robloxOAuthStartBody } from '@/lib/roblox-oauth';

const STATE: Record<
  AnalyticsAccessState,
  { label: string; tone: string; icon: typeof CheckCircle2 }
> = {
  connected: { label: 'Connected', tone: 'text-ok', icon: CheckCircle2 },
  missing_permission: { label: 'Missing permission', tone: 'text-warn', icon: CircleAlert },
  not_connected: { label: 'Not connected', tone: 'text-fg-2', icon: Link2Off },
  needs_universe: { label: 'Needs universe ID', tone: 'text-fg-2', icon: CircleDashed },
  not_checked: { label: 'Not checked yet', tone: 'text-fg-2', icon: CircleDashed },
  error: { label: 'Check failed', tone: 'text-danger', icon: CircleAlert },
};

export function AccessBadge({ state }: { state: AnalyticsAccessState }) {
  const { label, tone, icon: Icon } = STATE[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', tone)}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

/** One experience: where analytics access stands, who has to approve, and the next steps. */
export function AccessDetail({
  row,
  compact = false,
  /** When false, omit the inline reconnect control (parent already shows one). */
  showReconnect = true,
}: {
  row: AnalyticsAccessRowDto;
  compact?: boolean;
  showReconnect?: boolean;
}) {
  const { href } = useOrg();
  return (
    <div className="space-y-2 text-sm">
      <p className="text-fg-2">{row.detail}</p>
      {row.state !== 'connected' ? (
        <>
          <p className="text-xs text-fg-3">{row.approver}</p>
          <ol className="list-decimal space-y-1 pl-5 text-fg-2">
            {row.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {row.state === 'missing_permission' && row.connection?.method !== 'ROBLOX_API_KEY' ? (
            showReconnect ? (
              <ReconnectAnalytics row={row} />
            ) : null
          ) : compact ? (
            <Button asChild size="sm">
              <Link
                href={
                  row.state === 'needs_universe'
                    ? href(`/experiences/${row.project.id}/settings`)
                    : href(`/experiences/${row.project.id}/integration`)
                }
              >
                {row.state === 'needs_universe' ? 'Open experience settings' : 'Connect this game'}
              </Link>
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Starts OAuth again with the analytics scopes and Roblox’s permission screen. */
function ReconnectAnalytics({ row }: { row: AnalyticsAccessRowDto }) {
  const { org, csrfToken, href, can } = useOrg();
  const { leaving, go } = useLeavingForRedirect();
  const signIn = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: robloxOAuthStartBody({
          projectId: row.project.id,
          returnTo: href(`/experiences/${row.project.id}/integration`),
        }),
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => go(authorizationUrl),
  });
  if (!can('connection.create')) return null;
  const busy = signIn.isPending || leaving;
  return (
    <Button size="sm" variant="primary" disabled={busy} onClick={() => signIn.mutate()}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
      Reconnect Roblox
    </Button>
  );
}

/** Every experience in the studio and whether shipLua can read its Roblox analytics. */
export function AnalyticsAccessList() {
  const { org, can } = useOrg();
  const access = useAnalyticsAccess(org.id, can('analytics.read'));
  if (!can('analytics.read')) return null;
  return (
    <section className="rounded-lg bg-surface hairline shadow-panel">
      <header className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium">Analytics access</h2>
        <p className="mt-0.5 text-xs text-fg-3">
          Whether shipLua can read each experience’s Roblox analytics, and who has to approve it if
          not.
        </p>
      </header>
      <QueryState query={access}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="px-4 py-3 text-sm text-fg-2">No experiences yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((row) => (
                <li key={row.project.id} className="px-4 py-3">
                  <details className="group" open={row.state !== 'connected' && rows.length <= 3}>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm text-fg">{row.project.name}</span>
                        {row.connection?.isMock ? <DemoDataBadge label="Demo connection" /> : null}
                      </span>
                      <span className="flex items-center gap-3">
                        {row.checkedAt ? (
                          <span className="text-2xs text-fg-3">
                            Checked {timeAgo(row.checkedAt)}
                          </span>
                        ) : null}
                        <AccessBadge state={row.state} />
                      </span>
                    </summary>
                    <div className="mt-2">
                      <AccessDetail row={row} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}
