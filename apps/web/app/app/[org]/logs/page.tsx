'use client';

import type { SystemLogCategory, SystemLogEntry, SystemLogLevel } from '@luaflow/contracts';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  LogIn,
  RefreshCw,
  ScrollText,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { WorkLog } from '@/components/app/work-log';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState, LoadingState, PermissionDeniedState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { Select } from '@/components/ui/field';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';

const LEVELS: { value: 'all' | SystemLogLevel; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'error', label: 'Errors' },
  { value: 'warning', label: 'Warnings' },
  { value: 'success', label: 'Succeeded' },
  { value: 'info', label: 'Info' },
];

const CATEGORIES: { value: 'all' | SystemLogCategory; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'connections', label: 'Roblox connections' },
  { value: 'jobs', label: 'Background jobs' },
  { value: 'studio', label: 'Roblox Studio' },
];

const LEVEL_STYLE: Record<SystemLogLevel, { icon: typeof Info; className: string }> = {
  error: { icon: XCircle, className: 'text-danger' },
  warning: { icon: AlertTriangle, className: 'text-warn' },
  success: { icon: CheckCircle2, className: 'text-ok' },
  info: { icon: Info, className: 'text-fg-3' },
};

const PAGE = 50;

export default function LogsPage() {
  const { org, can } = useOrg();
  const allowed = can('logs.read');
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const section = params.get('tab') === 'work' ? 'work' : 'system';
  const level = LEVELS.find((l) => l.value === params.get('level'))?.value ?? 'all';
  const category = CATEGORIES.find((c) => c.value === params.get('category'))?.value ?? 'all';
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value === 'all') next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const logs = useInfiniteQuery({
    queryKey: ['orgs', org.id, 'logs', level, category],
    enabled: allowed,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ limit: String(PAGE) });
      if (level !== 'all') query.set('level', level);
      if (category !== 'all') query.set('category', category);
      if (pageParam) query.set('before', pageParam);
      return apiFetch<{ items: SystemLogEntry[] }>(`/orgs/${org.id}/logs?${query.toString()}`);
    },
    getNextPageParam: (last) => (last.items.length < PAGE ? undefined : last.items.at(-1)?.at),
    refetchInterval: 30_000,
  });
  const items = logs.data?.pages.flatMap((p) => p.items) ?? [];
  const errors = items.filter((e) => e.level === 'error').length;

  return (
    <>
      <PageHeader
        title="Logs"
        help={{
          title: 'Logs',
          body: 'System is what shipLua did for the studio. Work log is what your coding agent did for you, and only you see it.',
          href: '/docs/data-handling',
        }}
        description={
          section === 'work'
            ? 'What your coding agent did for you, and what’s left. Only you see your log.'
            : 'What shipLua did in the background for this studio and what went wrong. Messages never contain keys or tokens.'
        }
        actions={
          section === 'system' ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={logs.isFetching}
              onClick={() => void logs.refetch()}
            >
              <RefreshCw className={logs.isFetching ? 'animate-spin' : undefined} aria-hidden />
              Refresh
            </Button>
          ) : null
        }
        tabs={
          <SegmentedTabs
            label="Logs"
            tabs={[
              { value: 'system', label: 'System' },
              { value: 'work', label: 'Work log' },
            ]}
            value={section}
            onChange={(value) => setParam('tab', value === 'system' ? 'all' : value)}
          />
        }
      />
      <PageBody className="space-y-4">
        {section === 'work' ? (
          <WorkLog />
        ) : !allowed ? (
          <PermissionDeniedState action="view logs" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedTabs
                label="Severity"
                tabs={LEVELS.map((l) => ({
                  ...l,
                  count: l.value === 'error' && errors > 0 ? errors : null,
                }))}
                value={level}
                onChange={(value) => setParam('level', value)}
              />
              <Select
                aria-label="Source"
                value={category}
                onChange={(event) => setParam('category', event.target.value)}
                className="w-52 [&_.field-select]:h-8 [&_.field-select]:text-[13px]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            {logs.isPending ? (
              <LoadingState />
            ) : logs.isError ? (
              <ErrorState title="Couldn’t load logs">{errorMessage(logs.error)}</ErrorState>
            ) : items.length === 0 ? (
              <EmptyState icon={ScrollText} title="Nothing logged yet">
                {level === 'all' && category === 'all'
                  ? 'When shipLua checks Roblox, refreshes metrics or runs a review, it shows up here.'
                  : 'Nothing matches these filters.'}
              </EmptyState>
            ) : (
              <ol className="overflow-hidden rounded-xl bg-surface hairline shadow-panel">
                {items.map((entry) => (
                  <LogRow key={entry.id} entry={entry} />
                ))}
              </ol>
            )}
            {logs.hasNextPage ? (
              <div className="flex justify-center">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={logs.isFetchingNextPage}
                  onClick={() => void logs.fetchNextPage()}
                >
                  Load older
                </Button>
              </div>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}

function LogRow({ entry }: { entry: SystemLogEntry }) {
  const style = LEVEL_STYLE[entry.level];
  const Icon = style.icon;
  return (
    <li className="flex gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <Icon className={cn('mt-0.5 size-4 shrink-0', style.className)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-fg">{entry.title}</p>
        {entry.detail ? <p className="mt-0.5 text-xs text-fg-2">{entry.detail}</p> : null}
        <p className="mt-1 text-2xs text-fg-3">
          <time dateTime={entry.at} title={formatDateTime(entry.at)}>
            {timeAgo(entry.at)}
          </time>
          {entry.attempts && entry.attempts > 1 ? ` · ${entry.attempts} attempts` : ''}
          {' · '}
          <span className="font-mono">{entry.kind}</span>
        </p>
      </div>
      {entry.fix ? <FixAction fix={entry.fix} /> : null}
    </li>
  );
}

function FixAction({ fix }: { fix: NonNullable<SystemLogEntry['fix']> }) {
  const { org, csrfToken, href, can } = useOrg();
  const toast = useToast();
  const reconnect = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { returnTo: href('/integrations') },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
    onError: (error) => toast.error('Couldn’t start reconnecting', errorMessage(error)),
  });
  if (fix === 'reconnect_roblox' && can('connection.create')) {
    return (
      <Button
        size="sm"
        variant="primary"
        className="shrink-0 self-start"
        disabled={reconnect.isPending || reconnect.isSuccess}
        onClick={() => reconnect.mutate()}
      >
        <LogIn aria-hidden />
        Reconnect
      </Button>
    );
  }
  return (
    <Button asChild size="sm" variant="ghost" className="shrink-0 self-start">
      <Link href={href(fix === 'open_studio' ? '/settings' : '/integrations')}>
        {fix === 'open_studio' ? 'Studio settings' : 'Integrations'}
      </Link>
    </Button>
  );
}
