'use client';

import {
  ORG_ICON_MAX_BYTES,
  ORG_ICON_TYPES,
  type OrgDto,
  type SessionSummary,
  type UpdateOrgRequest,
} from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Gift, Loader2, Monitor } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type ChangeEvent, type FormEvent } from 'react';
import { AiToolsPanel } from '@/components/app/ai-tools';
import { PaymentMethodsList, PlanSummary } from '@/components/billing/plan-summary';
import { useBillingSummary } from '@/lib/billing';
import { AssistantSettingsPanel } from '@/components/app/assistant-settings';
import { StudioInstallPanel, StudioSessionsPanel } from '@/components/app/studio-plugin';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { StudioIcon } from '@/components/app/studio-icon';
import { SignInMethodsPanel } from '@/components/app/sign-in-methods';
import { TwoStepSignIn } from '@/components/app/two-step';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { AgentPersona } from '@/components/settings/agent-persona';
import { AiDefaults } from '@/components/settings/ai-defaults';
import { PlanSettingsPanel } from '@/components/settings/plan-settings';
import { NotificationSettings } from '@/components/settings/notification-settings';
import { DeleteAccount } from '@/components/settings/delete-account';
import { ProfileSettings } from '@/components/settings/profile-settings';
import { ApiError, apiFetch, apiUpload } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys, useSessions } from '@/lib/queries';
import { formText } from '@/lib/form';

const TABS = [
  { value: 'account', label: 'Account' },
  { value: 'studio', label: 'Studio' },
  { value: 'notifications', label: 'Notifications' },
  { value: 'ai', label: 'AI' },
  { value: 'usage', label: 'Plan and billing' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function SettingsView() {
  const { can } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: Tab = TABS.find((t) => t.value === params.get('tab'))?.value ?? 'account';
  return (
    <>
      <PageHeader
        title="Settings"
        description="Your account, this studio, what you hear about and how ShipLua's AI works for you."
      />
      <PageBody className="space-y-6">
        <SegmentedTabs
          tabs={TABS}
          value={tab}
          label="Settings section"
          onChange={(next) => router.replace(`${pathname}?tab=${next}`, { scroll: false })}
        />
        <div className="max-w-3xl space-y-6">
          {tab === 'account' ? (
            <>
              <ProfileSettings />
              <SignInMethodsPanel />
              <TwoStepSignIn />
              <Sessions />
              <DeleteAccount />
            </>
          ) : null}
          {tab === 'studio' ? (
            <>
              <StudioSessionsPanel />
              {can('org.update') ? <WorkspaceSettings /> : <StudioSummary />}
              <StudioInstallPanel />
              <AiToolsPanel />
            </>
          ) : null}
          {tab === 'notifications' ? <NotificationSettings /> : null}
          {tab === 'ai' ? (
            <>
              <AiDefaults />
              <AgentPersona />
              <PlanSettingsPanel />
              <AssistantSettingsPanel />
            </>
          ) : null}
          {tab === 'usage' ? <UsageAndBilling /> : null}
        </div>
      </PageBody>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsView />
    </Suspense>
  );
}

/** What members who cannot edit the studio still see about it. */
function StudioSummary() {
  const { org } = useOrg();
  return (
    <Panel title="Studio">
      <div className="flex items-center gap-4">
        <StudioIcon org={org} className="size-12 rounded-lg text-base" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-fg">{org.name}</p>
          <p className="text-xs text-fg-3">
            {org.description ?? 'No description.'} Owners and admins can change these details.
          </p>
        </div>
      </div>
    </Panel>
  );
}

/** The plan at a glance; the full history, plans and gifts are on Plan and billing. */
function UsageAndBilling() {
  const { org, href, can } = useOrg();
  const canSee = can('billing.read');
  const overview = useBillingSummary(org.id, canSee);
  if (!canSee) {
    return (
      <Panel title="Plan and billing">
        <p className="text-sm text-fg-2">
          The studio owner and admins can see the plan and credits. Ask them if AI jobs stop
          starting.
        </p>
      </Panel>
    );
  }
  return (
    <>
      <Panel
        title="Plan and usage"
        actions={
          <Button asChild size="sm" variant="secondary">
            <Link href={href('/billing')}>
              <CreditCard aria-hidden />
              Open Plan and billing
            </Link>
          </Button>
        }
      >
        <QueryState query={overview} permission="see billing for this studio">
          {(data) => <PlanSummary data={data} />}
        </QueryState>
      </Panel>
      {can('billing.manage') && overview.data?.payments.enabled ? (
        <Panel title="Payment methods">
          <PaymentMethodsList orgId={org.id} enabled />
        </Panel>
      ) : null}
      <Panel title="More">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href={href('/billing#gifts')}>
              <Gift aria-hidden />
              Gift a plan or credits
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={href('/billing')}>Redeem a code or invite friends</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={href('/settings?tab=ai')}>AI request limits</Link>
          </Button>
        </div>
      </Panel>
    </>
  );
}

function WorkspaceSettings() {
  const { org, csrfToken } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const update = useMutation({
    mutationFn: (body: UpdateOrgRequest) =>
      apiFetch<{ org: OrgDto }>(`/orgs/${org.id}`, { method: 'PATCH', body, csrfToken }),
    onSuccess: async ({ org: updated }) => {
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      setSaved(true);
      if (updated.slug !== org.slug) {
        router.replace(`/app/${updated.slug}/settings?tab=studio`);
      }
    },
  });
  const error = update.error instanceof ApiError ? update.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const name = formText(form, 'name');
    const slug = formText(form, 'slug');
    const description = formText(form, 'description');
    const group = formText(form, 'robloxGroupId');
    const body: UpdateOrgRequest = {
      ...(name !== org.name ? { name } : {}),
      ...(slug !== org.slug ? { slug } : {}),
      ...(description !== (org.description ?? '')
        ? { description: description === '' ? null : description }
        : {}),
      ...(group !== (org.robloxGroupId ?? '')
        ? { robloxGroupId: group === '' ? null : group }
        : {}),
    };
    if (Object.keys(body).length === 0) {
      setSaved(true);
      return;
    }
    update.mutate(body);
  }

  return (
    <Panel title="Studio">
      <div className="space-y-5">
        <StudioIconField />
        <form onSubmit={onSubmit} className="space-y-4">
          <FormError
            message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
          />
          <Field label="Name" htmlFor="org-name" error={fieldErrors.name}>
            <Input id="org-name" name="name" defaultValue={org.name} required maxLength={80} />
          </Field>
          <Field
            label="Description"
            htmlFor="org-description"
            hint="What the studio makes. People you invite see it before they join."
            error={fieldErrors.description}
          >
            <Textarea
              id="org-description"
              name="description"
              defaultValue={org.description ?? ''}
              maxLength={500}
              rows={2}
            />
          </Field>
          <Field
            label="Roblox group ID"
            htmlFor="org-group"
            hint="Optional. The number in your group's URL, roblox.com/communities/<ID>/…"
            error={fieldErrors.robloxGroupId}
          >
            <Input
              id="org-group"
              name="robloxGroupId"
              defaultValue={org.robloxGroupId ?? ''}
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={18}
              className="font-mono text-xs sm:w-56"
            />
          </Field>
          <Field
            label="URL"
            htmlFor="org-slug"
            hint="Changing this changes every link to this studio."
            error={fieldErrors.slug}
          >
            <Input
              id="org-slug"
              name="slug"
              defaultValue={org.slug}
              required
              minLength={3}
              maxLength={48}
              className="font-mono text-xs"
            />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={update.isPending}>
              {update.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save
            </Button>
            {saved ? (
              <span role="status" className="text-xs text-ok">
                Saved
              </span>
            ) : null}
          </div>
        </form>
      </div>
    </Panel>
  );
}

/** Upload or remove the studio icon. Square images look best; it is shown at 28 px. */
function StudioIconField() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) =>
      apiUpload<{ org: OrgDto }>(`/orgs/${org.id}/icon`, file, csrfToken, file.type, 'PUT'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.orgs }),
    onError: (caught) =>
      setError(caught instanceof ApiError ? caught.body.message : 'The icon could not be saved.'),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch(`/orgs/${org.id}/icon`, { method: 'DELETE', csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.orgs }),
  });

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!(ORG_ICON_TYPES as readonly string[]).includes(file.type)) {
      setError('Use a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > ORG_ICON_MAX_BYTES) {
      setError('The icon must be 512 KB or smaller.');
      return;
    }
    upload.mutate(file);
  }

  const busy = upload.isPending || remove.isPending;
  return (
    <div className="flex items-center gap-4">
      <StudioIcon org={org} className="size-12 rounded-lg text-base" />
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm" disabled={busy}>
            <label className="cursor-pointer">
              {upload.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {org.iconUpdatedAt ? 'Change icon' : 'Upload icon'}
              <input
                type="file"
                accept={ORG_ICON_TYPES.join(',')}
                className="sr-only"
                onChange={onFile}
                disabled={busy}
              />
            </label>
          </Button>
          {org.iconUpdatedAt ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-fg-3">Square PNG, JPEG or WebP, up to 512 KB.</p>
        <FormError message={error} />
      </div>
    </div>
  );
}

function Sessions() {
  const { csrfToken } = useOrg();
  const sessions = useSessions();
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/sessions/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.sessions }),
  });
  return (
    <section id="sessions" className="scroll-mt-16">
      <Panel
        title="Signed-in sessions"
        description="Sign out anything you don’t recognise."
        bodyClassName="p-0"
      >
        <QueryState query={sessions} loading={<LoadingState />}>
          {(items) => (
            <ul className="divide-y divide-line">
              {items.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  pending={revoke.isPending && revoke.variables === session.id}
                  onRevoke={() => revoke.mutate(session.id)}
                />
              ))}
            </ul>
          )}
        </QueryState>
      </Panel>
    </section>
  );
}

function SessionRow({
  session,
  pending,
  onRevoke,
}: {
  session: SessionSummary;
  pending: boolean;
  onRevoke: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Monitor className="size-4 shrink-0 text-fg-3" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-fg">
          {describeAgent(session.userAgent)}
          {session.current ? (
            <span className="ml-2 font-mono text-2xs text-fg-2">THIS DEVICE</span>
          ) : null}
        </p>
        <p className="truncate text-xs text-fg-3">
          {session.ipAddress ?? 'Unknown address'} · active {timeAgo(session.lastSeenAt)}
        </p>
      </div>
      {!session.current ? (
        <Button variant="ghost" size="sm" onClick={onRevoke} disabled={pending}>
          Sign out
        </Button>
      ) : null}
    </li>
  );
}

function describeAgent(agent: string | null): string {
  if (!agent) {
    return 'Unknown device';
  }
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Chrome\//.test(agent)
      ? 'Chrome'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Safari\//.test(agent)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(agent)
    ? 'Windows'
    : /Mac OS X/.test(agent)
      ? 'macOS'
      : /Android/.test(agent)
        ? 'Android'
        : /iPhone|iPad/.test(agent)
          ? 'iOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : null;
  return os ? `${browser} on ${os}` : browser;
}
