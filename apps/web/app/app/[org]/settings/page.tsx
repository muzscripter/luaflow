'use client';

import type { OrgDto, SessionSummary } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Monitor } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AiToolsPanel } from '@/components/app/ai-tools';
import { AssistantSettingsPanel } from '@/components/app/assistant-settings';
import { StudioPluginPanel } from '@/components/app/studio-plugin';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { SignInMethodsPanel } from '@/components/app/sign-in-methods';
import { TwoStepSignIn } from '@/components/app/two-step';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { keys, useMe, useSessions } from '@/lib/queries';
import { formText } from '@/lib/form';

export default function SettingsPage() {
  const { can } = useOrg();
  return (
    <>
      <PageHeader title="Settings" />
      <PageBody>
        <div className="max-w-3xl space-y-6">
          {can('org.update') ? <WorkspaceSettings /> : null}
          <AssistantSettingsPanel />
          <StudioPluginPanel />
          <AiToolsPanel />
          <Account />
          <Suspense>
            <SignInMethodsPanel />
          </Suspense>
          <TwoStepSignIn />
          <Sessions />
        </div>
      </PageBody>
    </>
  );
}

function WorkspaceSettings() {
  const { org, csrfToken } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const update = useMutation({
    mutationFn: (body: { name?: string; slug?: string }) =>
      apiFetch<{ org: OrgDto }>(`/orgs/${org.id}`, { method: 'PATCH', body, csrfToken }),
    onSuccess: async ({ org: updated }) => {
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      setSaved(true);
      if (updated.slug !== org.slug) {
        router.replace(`/app/${updated.slug}/settings`);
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
    update.mutate({
      ...(name !== org.name ? { name } : {}),
      ...(slug !== org.slug ? { slug } : {}),
    });
  }

  return (
    <Panel title="Workspace">
      <form onSubmit={onSubmit} className="space-y-4">
        <FormError
          message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
        />
        <Field label="Name" htmlFor="org-name" error={fieldErrors.name}>
          <Input id="org-name" name="name" defaultValue={org.name} required maxLength={80} />
        </Field>
        <Field
          label="URL"
          htmlFor="org-slug"
          hint="Changing this changes every link to this workspace."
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
    </Panel>
  );
}

function Account() {
  const me = useMe();
  const user = me.data?.user;
  if (!user) {
    return null;
  }
  return (
    <Panel title="Your account">
      <dl className="grid gap-3 text-sm sm:grid-cols-[160px_1fr]">
        <dt className="text-fg-3">Name</dt>
        <dd className="text-fg">{user.displayName}</dd>
        <dt className="text-fg-3">Email</dt>
        <dd className="text-fg">
          {user.email}{' '}
          <span className="text-xs text-fg-3">
            {user.emailVerified ? '· verified' : '· not verified yet'}
          </span>
        </dd>
        <dt className="text-fg-3">Member since</dt>
        <dd className="text-fg">{formatDateTime(user.createdAt)}</dd>
      </dl>
    </Panel>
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
