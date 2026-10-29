'use client';

import type { AnalyticsEnvironmentDto, IngestKeyDto, SdkStatusDto } from '@luaflow/contracts';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { JobProgress, type JobStage } from '@/components/ai/job-progress';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { useShellLayout } from '@/components/app/shell-layout';
import { useExperience } from '@/components/experience/experience-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CodeBlock } from '@/components/ui/code-block';
import { CopyButton } from '@/components/ui/copy-field';
import { Field, Input } from '@/components/ui/field';
import { Panel, Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import {
  activeKeys,
  apiHost,
  categoryRows,
  isOutdated,
  QUICK_START_LUAU,
  SDK_STAGE,
  SECRET_NAME,
  statusRefreshMs,
  useSdkKeyMutations,
  useSdkStatus,
} from '@/lib/sdk-setup';
import { ConfirmDialog, readApiError, StatusChip, TableFrame, td, th } from './parts';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'keys', label: 'Keys' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** shipLua SDK setup for one game: steps, status and ingest keys. Sits on the Integration page. */
export function SdkSetup() {
  return (
    <Suspense>
      <SdkSetupBody />
    </Suspense>
  );
}

function SdkSetupBody() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, href } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const tab: Tab = params.get('tab') === 'keys' ? 'keys' : 'overview';
  const status = useSdkStatus(org.id, projectId);
  const [creating, setCreating] = useState(false);

  return (
    <section aria-labelledby="sdk-setup" className="space-y-4">
      <div>
        <h2 id="sdk-setup" className="text-sm font-medium text-fg">
          shipLua event SDK
        </h2>
        <p className="mt-1 text-sm text-fg-3">
          Your own events for funnels and distributions, plus A/B tests and remote configs in game.
        </p>
      </div>
      <SegmentedTabs
        tabs={TABS}
        value={tab}
        label="Integration"
        onChange={(next) =>
          router.replace(
            `${href(`/experiences/${projectId}/integration`)}${next === 'keys' ? '?tab=keys' : ''}`,
            { scroll: false },
          )
        }
      />
      <QueryState
        query={status}
        loading={<Skeleton className="h-96 w-full" />}
        notFound="The SDK isn’t available for this experience."
        permission="view this experience’s SDK setup"
      >
        {(data) =>
          tab === 'keys' ? (
            <KeysTab projectId={projectId} status={data} onCreate={() => setCreating(true)} />
          ) : (
            <Overview
              status={data}
              updatedAt={status.dataUpdatedAt}
              refreshing={status.isFetching}
              onRefresh={() => void status.refetch()}
              onCreate={() => setCreating(true)}
            />
          )
        }
      </QueryState>
      <CreateKeyDialog projectId={projectId} open={creating} onOpenChange={setCreating} />
    </section>
  );
}

// ───────────── Overview ─────────────

function Overview({
  status,
  updatedAt,
  refreshing,
  onRefresh,
  onCreate,
}: {
  status: SdkStatusDto;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
      <SetupSteps status={status} onCreate={onCreate} />
      <div className="min-w-0 space-y-6">
        <StatusCard
          status={status}
          updatedAt={updatedAt}
          refreshing={refreshing}
          onRefresh={onRefresh}
        />
        <CategoryGrid status={status} />
        <Rejections status={status} />
      </div>
    </div>
  );
}

function Step({
  number,
  title,
  done,
  children,
}: {
  number: number;
  title: string;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-4 border-b border-line px-4 py-5 last:border-b-0 sm:px-5">
      <span
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums',
          done ? 'bg-ok/15 text-ok' : 'bg-surface-3 text-fg-2 hairline',
        )}
      >
        {done ? <Check className="size-3.5" aria-label="Done" /> : number}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium text-fg">{title}</h3>
        <div className="mt-1.5 space-y-3 text-sm leading-6 text-fg-2">{children}</div>
      </div>
    </li>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md bg-bg-subtle py-1 pr-1 pl-3 hairline">
      <span className="shrink-0 text-xs text-fg-3">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{value}</code>
      <CopyButton value={value} label={label.toLowerCase()} />
    </div>
  );
}

/**
 * Setup with the agent: it walks through the steps and checks the install with the SDK status
 * tool. The key itself goes into Roblox Secrets by hand, never into the chat.
 */
function AgentSetup() {
  const layout = useShellLayout();
  const { project } = useExperience();
  return (
    <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-fg">
          Prefer a guide? Let shipLua’s agent walk you through it
        </p>
        <p className="mt-0.5 text-fg-3">
          It explains each step and checks whether events arrive. Store the ingest key in Roblox
          Secrets yourself; don’t paste it into the chat or any AI tool.
        </p>
      </div>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          layout.askAgent(
            `Walk me through setting up the shipLua SDK for ${project.name}, one step at a time. After I say a step is done, check the SDK status and tell me what you see. Don't ask me for the ingest key; I'll store it in Roblox Secrets myself.`,
          )
        }
      >
        <Sparkles aria-hidden />
        Set up with the agent
      </Button>
    </div>
  );
}

/** What the server has seen of the setup: a key, test events from Studio, live events. */
function sdkStages(status: SdkStatusDto, hasKey: boolean): JobStage[] {
  const testing = Boolean(status.lastTestEventAt);
  const live = status.stage === 'receiving_events';
  return [
    {
      id: 'key',
      label: 'Ingest key created',
      status: hasKey ? 'complete' : 'running',
      detail: 'Create a key in step 1.',
    },
    {
      id: 'test',
      label: 'Test events from Studio',
      status: testing || live ? 'complete' : hasKey ? 'running' : 'pending',
      detail: 'Store the key, add the SDK and press Play. Checked every few seconds.',
      note: status.lastTestEventAt ? timeAgo(status.lastTestEventAt) : undefined,
      weight: 2,
    },
    {
      id: 'live',
      label: 'Live events from the published game',
      status: live ? 'complete' : testing ? 'running' : 'pending',
      detail: 'Put the live key in your published experience and publish.',
      note: status.lastEventAt ? timeAgo(status.lastEventAt) : undefined,
    },
  ];
}

function SetupSteps({ status, onCreate }: { status: SdkStatusDto; onCreate: () => void }) {
  const { can } = useOrg();
  const keys = activeKeys(status.keys);
  const hasKey = keys.length > 0;
  const host = apiHost();
  return (
    <Panel
      title="Let’s get your game connected"
      description="Five steps, about ten minutes. The status on the right updates as events arrive."
      bodyClassName="p-0"
    >
      <AgentSetup />
      <JobProgress
        title="Setup progress"
        stages={sdkStages(status, hasKey)}
        className="m-4 sm:mx-5"
      />
      <ol>
        <Step number={1} title="Create an ingest key" done={hasKey}>
          <p>
            One key per environment: a <strong className="font-medium text-fg">test</strong> key for
            Studio and a <strong className="font-medium text-fg">live</strong> key for your
            published game. The key only sends events; it can’t read anything.
          </p>
          {can('analytics.sdk.manage') ? (
            <Button size="sm" variant={hasKey ? 'secondary' : 'primary'} onClick={onCreate}>
              <Plus aria-hidden />
              {hasKey ? 'Create another key' : 'Create ingest key'}
            </Button>
          ) : (
            <p className="text-xs text-fg-3">
              Ask an owner, admin or developer to create a key. Your role can view setup only.
            </p>
          )}
        </Step>
        <Step number={2} title="Store it in Roblox Secrets">
          <p>
            In Creator Hub, open your experience, then Secrets, and add a secret with this name.
            Paste the key as its value and allow only the shipLua API domain.
          </p>
          <div className="grid gap-2">
            <CopyLine label="Name" value={SECRET_NAME} />
            <CopyLine label="Domain" value={host} />
          </div>
          <p className="text-xs text-fg-3">
            Never paste the key into a script: secrets stay on Roblox servers and out of your place
            file.
          </p>
        </Step>
        <Step number={3} title="Add the shipLua SDK to ServerScriptService">
          <p>
            Add the shipLua ModuleScript to ServerScriptService and name it ShipLua. The download
            and full reference will be in the{' '}
            <Link href="/docs" className="text-fg underline underline-offset-4">
              SDK docs
            </Link>{' '}
            (coming soon). Then start it from a server script:
          </p>
          <div className="relative">
            <CodeBlock
              lines={QUICK_START_LUAU}
              label="ServerScriptService / Analytics.server.lua"
            />
            <CopyButton
              value={QUICK_START_LUAU.join('\n')}
              label="quick start code"
              className="absolute top-0.5 right-1"
            />
          </div>
        </Step>
        <Step
          number={4}
          title="Play in Studio with a test key"
          done={Boolean(status.lastTestEventAt)}
        >
          <p>
            Use the test key in Studio so test sessions never mix with player numbers. Press Play;
            test events appear here within a minute.
          </p>
          {status.lastTestEventAt ? (
            <p className="text-xs text-fg-3">Last test event {timeAgo(status.lastTestEventAt)}.</p>
          ) : null}
        </Step>
        <Step number={5} title="Publish" done={status.stage === 'receiving_events'}>
          <p>
            Put the live key in the secret for your published experience and publish. The status
            turns Healthy once live events arrive from real servers.
          </p>
        </Step>
      </ol>
    </Panel>
  );
}

function StatusCard({
  status,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  status: SdkStatusDto;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const stage = SDK_STAGE[status.stage];
  const polling = statusRefreshMs(status.stage);
  const outdated = isOutdated(status.sdkVersion, status.latestSdkVersion);
  const facts: [string, ReactNode][] = [
    [
      'SDK version',
      status.sdkVersion ? (
        <span className={outdated ? 'text-status-warn' : undefined}>
          {status.sdkVersion}
          {outdated ? ` (update to ${status.latestSdkVersion})` : ''}
        </span>
      ) : (
        'Not seen yet'
      ),
    ],
    ['First event', status.firstEventAt ? formatDateTime(status.firstEventAt) : 'None yet'],
    ['Last live event', status.lastEventAt ? timeAgo(status.lastEventAt) : 'None yet'],
    ['Last test event', status.lastTestEventAt ? timeAgo(status.lastTestEventAt) : 'None yet'],
  ];
  return (
    <Panel
      title="Integration"
      actions={<StatusChip tone={stage.tone} label={stage.label} pulse={stage.waiting} />}
    >
      <div aria-live="polite" className="flex gap-3">
        {stage.waiting ? (
          <span
            aria-hidden
            className="mt-1 size-3.5 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-fg"
          />
        ) : status.stage === 'stale' ? (
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warn" aria-hidden />
        ) : status.stage === 'receiving_events' ? (
          <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
        ) : null}
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg">{stage.title}</p>
          <p className="mt-1 text-sm leading-6 text-fg-2">{stage.body}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-2xs text-fg-3">{label}</dt>
            <dd className="mt-0.5 truncate text-xs text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-center justify-between gap-2 text-2xs text-fg-3">
        <span>
          {polling === 10_000 ? 'Checking every 10 seconds' : 'Checked'}
          {updatedAt ? ` · ${timeAgo(new Date(updatedAt).toISOString())}` : ''}
        </span>
        <Button variant="ghost" size="sm" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={refreshing ? 'animate-spin' : undefined} aria-hidden />
          Refresh
        </Button>
      </div>
    </Panel>
  );
}

function CategoryGrid({ status }: { status: SdkStatusDto }) {
  const rows = categoryRows(status);
  return (
    <Panel
      title="Events by category"
      description="Live keys, last 24 hours"
      actions={
        <span className="text-right text-2xs text-fg-3 tabular-nums">
          Total events sent yesterday
          <span className="block text-sm font-medium text-fg">
            {formatNumber(status.eventsYesterday)}
          </span>
        </span>
      }
    >
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.category} className="min-w-0 rounded-md bg-bg-subtle px-3 py-2 hairline">
            <span className="block truncate text-xs text-fg">{row.label}</span>
            <span className="mt-1 flex items-center justify-between gap-2">
              <span className="text-2xs text-fg-3 tabular-nums">{formatNumber(row.count)}</span>
              <StatusChip
                tone={row.tracking ? 'ok' : 'idle'}
                label={row.tracking ? 'Tracking' : 'Not tracking'}
              />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-2xs text-fg-3 tabular-nums">
        {formatNumber(status.eventsToday)} events so far today
      </p>
    </Panel>
  );
}

function Rejections({ status }: { status: SdkStatusDto }) {
  return (
    <Panel
      title="Rejected events"
      description="Events the API refused, grouped by reason. Your other events still count."
    >
      {status.rejections.length === 0 ? (
        <p className="text-sm text-fg-3">No rejected events.</p>
      ) : (
        <ul className="space-y-3">
          {status.rejections.map((rejection) => (
            <li key={rejection.reason} className="text-sm">
              <p className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-fg">{rejection.reason}</span>
                <span className="shrink-0 text-xs text-danger tabular-nums">
                  {formatNumber(rejection.count)}
                </span>
              </p>
              <p className="text-2xs text-fg-3">Last {timeAgo(rejection.lastAt)}</p>
              {rejection.sample !== null && rejection.sample !== undefined ? (
                <details className="mt-1">
                  <summary className="cursor-pointer text-2xs text-fg-3 hover:text-fg">
                    Show a sample
                  </summary>
                  <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-bg-subtle p-2 font-mono text-2xs break-all whitespace-pre-wrap text-fg-2 hairline">
                    {JSON.stringify(rejection.sample, null, 2)}
                  </pre>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ───────────── Keys ─────────────

function EnvironmentBadge({ environment }: { environment: AnalyticsEnvironmentDto }) {
  return <StatusChip tone={environment === 'LIVE' ? 'ok' : 'accent'} label={environment} />;
}

function KeysTab({
  projectId,
  status,
  onCreate,
}: {
  projectId: string;
  status: SdkStatusDto;
  onCreate: () => void;
}) {
  const { can } = useOrg();
  const manage = can('analytics.sdk.manage');
  const [revoking, setRevoking] = useState<IngestKeyDto | null>(null);
  const create = manage ? (
    <Button size="sm" variant="primary" onClick={onCreate}>
      <Plus aria-hidden />
      Create key
    </Button>
  ) : null;

  if (status.keys.length === 0) {
    return (
      <EmptyState icon={KeyRound} title="No ingest keys" action={create}>
        The SDK sends events with an ingest key. Create a test key for Studio and a live key for
        your published game.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-2">
          Keys only send events. Revoke a key if it leaks; game servers using it stop at once.
        </p>
        {create}
      </div>
      <TableFrame label="Ingest keys">
        <thead>
          <tr>
            <th className={th}>Label</th>
            <th className={th}>Environment</th>
            <th className={th}>Key</th>
            <th className={th}>Created</th>
            <th className={th}>Last used</th>
            <th className={cn(th, 'text-right')}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {status.keys.map((key) => (
            <tr key={key.id} className={cn('border-t border-line', key.revokedAt && 'text-fg-3')}>
              <td className={cn(td, 'text-fg')}>{key.label}</td>
              <td className={td}>
                <EnvironmentBadge environment={key.environment} />
              </td>
              <td className={cn(td, 'font-mono text-xs')}>{key.prefix}…</td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                <span title={formatDateTime(key.createdAt)}>{timeAgo(key.createdAt)}</span>
              </td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                {key.lastUsedAt ? timeAgo(key.lastUsedAt) : 'Never'}
              </td>
              <td className={cn(td, 'text-right')}>
                {key.revokedAt ? (
                  <span className="text-xs">Revoked {timeAgo(key.revokedAt)}</span>
                ) : manage ? (
                  <Button variant="ghost" size="sm" onClick={() => setRevoking(key)}>
                    Revoke
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </TableFrame>
      <RevokeDialog projectId={projectId} target={revoking} onClose={() => setRevoking(null)} />
    </div>
  );
}

function RevokeDialog({
  projectId,
  target,
  onClose,
}: {
  projectId: string;
  target: IngestKeyDto | null;
  onClose: () => void;
}) {
  const { org, csrfToken } = useOrg();
  const { revokeKey } = useSdkKeyMutations(org.id, projectId, csrfToken);
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          onClose();
        }
      }}
      title={`Revoke ${target?.label ?? 'key'}?`}
      confirmLabel="Revoke key"
      danger
      pending={revokeKey.isPending}
      error={error}
      onConfirm={() => {
        if (!target) return;
        revokeKey.mutate(target.id, {
          onSuccess: () => {
            toast({ title: 'Key revoked', description: target.label });
            onClose();
          },
          onError: (caught) => setError(readApiError(caught, 'The key was not revoked.').message),
        });
      }}
    >
      <p>
        Game servers using this {target?.environment === 'LIVE' ? 'live' : 'test'} key stop sending
        events right away. This can’t be undone.
      </p>
      <p>Create a new key first and update the Roblox secret if the game should keep reporting.</p>
    </ConfirmDialog>
  );
}

function CreateKeyDialog({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const { createKey } = useSdkKeyMutations(org.id, projectId, csrfToken);
  const [environment, setEnvironment] = useState<AnalyticsEnvironmentDto>('TEST');
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  if (!can('analytics.sdk.manage')) return null;

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) {
      // The secret lives only in this dialog; closing forgets it.
      setSecret(null);
      setError(null);
      setFieldErrors({});
      setEnvironment('TEST');
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    try {
      const created = await createKey.mutateAsync({
        label: formText(form, 'label').trim(),
        environment,
      });
      setSecret(created.secret);
    } catch (caught) {
      const read = readApiError(
        caught,
        'The key was not created. Check your connection and try again.',
      );
      setFieldErrors(read.fields);
      setError(Object.keys(read.fields).length ? null : read.message);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[10vh] left-1/2 z-50 max-h-[84dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-pop hairline">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold tracking-tight">
                {secret ? 'Copy your ingest key' : 'Create ingest key'}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                {secret
                  ? 'Store it in Roblox Secrets as ShipLuaIngestKey.'
                  : 'The SDK sends events with it. It can’t read any data.'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          {secret ? (
            <div className="space-y-4 px-5 py-5">
              <p
                role="alert"
                className="flex items-start gap-2 rounded-md border border-status-warn/30 bg-status-warn/[0.06] px-3 py-2 text-sm text-fg"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-warn" aria-hidden />
                This is the only time shipLua shows this key. Copy it now; if you lose it, revoke it
                and create a new one.
              </p>
              <div className="flex items-center gap-2 rounded-md bg-bg-subtle py-1 pr-1 pl-3 hairline">
                <code className="min-w-0 flex-1 font-mono text-xs break-all text-fg">{secret}</code>
                <CopyButton value={secret} label="ingest key" />
              </div>
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => close(false)}>
                  I’ve stored it
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void onSubmit(event)} noValidate>
              <div className="space-y-4 px-5 py-5">
                <Field
                  label="Label"
                  htmlFor="key-label"
                  error={fieldErrors.label}
                  hint="Where it is used, e.g. Studio testing"
                >
                  <Input
                    id="key-label"
                    name="label"
                    required
                    maxLength={60}
                    autoFocus
                    placeholder="Studio testing"
                    aria-invalid={Boolean(fieldErrors.label)}
                  />
                </Field>
                <fieldset className="space-y-2">
                  <legend className="text-xs font-medium text-fg-2">Environment</legend>
                  {(
                    [
                      [
                        'TEST',
                        'Test',
                        'For Studio. Events show in Live events and stay out of your numbers.',
                      ],
                      [
                        'LIVE',
                        'Live',
                        'For the published game. Events count toward analytics and experiments.',
                      ],
                    ] as const
                  ).map(([value, label, help]) => (
                    <label
                      key={value}
                      className={cn(
                        'flex cursor-pointer gap-3 rounded-md px-3 py-2.5 hairline',
                        environment === value ? 'bg-surface-3' : 'bg-bg-subtle hover:bg-surface-2',
                      )}
                    >
                      <input
                        type="radio"
                        name="environment"
                        value={value}
                        checked={environment === value}
                        onChange={() => setEnvironment(value)}
                        className="mt-1 accent-[var(--color-accent)]"
                      />
                      <span>
                        <span className="block text-sm text-fg">{label}</span>
                        <span className="block text-xs text-fg-3">{help}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <FormError message={error} />
              </div>
              <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
                <Dialog.Close asChild>
                  <Button variant="ghost">Cancel</Button>
                </Dialog.Close>
                <Button type="submit" variant="primary" disabled={createKey.isPending}>
                  {createKey.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Create key
                </Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
