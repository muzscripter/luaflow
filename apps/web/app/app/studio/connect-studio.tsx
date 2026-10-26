'use client';

import type { ProjectDto, StudioPairingInfo } from '@luaflow/contracts';
import { roleCan } from '@luaflow/policy';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, MonitorSmartphone } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Wordmark } from '@/components/brand';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formatStudioCode } from '@/lib/studio';
import { keys, useMe, useOrgs } from '@/lib/queries';

const selectClass = 'h-9 w-full rounded-md bg-bg-subtle px-2 text-sm text-fg hairline';

/** Approves a sign-in code shown by the LuaFlow plugin in Roblox Studio. */
export function ConnectStudio() {
  const params = useSearchParams();
  const me = useMe();
  const orgs = useOrgs();
  const queryClient = useQueryClient();
  const allowed = (orgs.data ?? []).filter((item) => roleCan(item.role, 'studio.connect'));
  const [code, setCode] = useState(formatStudioCode(params.get('code') ?? ''));
  const [orgId, setOrgId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [done, setDone] = useState<{ project: string; workspace: string } | null>(null);

  const org = allowed.find((item) => item.org.id === orgId) ?? allowed[0];
  const projects = useQuery({
    queryKey: keys.projects(org?.org.id ?? ''),
    queryFn: async () =>
      (await apiFetch<{ items: ProjectDto[] }>(`/orgs/${org?.org.id}/projects`)).items,
    enabled: Boolean(org),
  });
  const active = (projects.data ?? []).filter((p) => p.status === 'ACTIVE');
  const project = active.find((p) => p.id === projectId) ?? active[0];
  const complete = /^[A-Z]{4}-[A-Z]{4}$/.test(code);
  const pairing = useQuery({
    queryKey: ['studio-pairing', org?.org.id, code],
    queryFn: async () =>
      (
        await apiFetch<{ pairing: StudioPairingInfo }>(
          `/orgs/${org?.org.id}/studio/pairings/${code}`,
        )
      ).pairing,
    enabled: Boolean(org) && complete,
    retry: false,
  });

  const approve = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org?.org.id}/studio/pairings/approve`, {
        method: 'POST',
        body: { userCode: code, projectId: project?.id },
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: async () => {
      setDone({ project: project?.name ?? '', workspace: org?.org.name ?? '' });
      await queryClient.invalidateQueries({ queryKey: ['orgs', org?.org.id, 'studio'] });
    },
  });
  const deny = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org?.org.id}/studio/pairings/${code}/deny`, {
        method: 'POST',
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: () => {
      setCode('');
      void pairing.refetch();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (complete && project) {
      approve.mutate();
    }
  }

  const lookupError =
    pairing.error instanceof ApiError
      ? pairing.error.body.message
      : pairing.error
        ? 'Something went wrong.'
        : null;
  const actionError =
    approve.error instanceof ApiError
      ? approve.error.body.message
      : deny.error instanceof ApiError
        ? deny.error.body.message
        : null;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div aria-hidden className="bg-grid absolute inset-0 opacity-60" />
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Wordmark />
        <Button asChild variant="ghost" size="sm">
          <Link href="/app">Dashboard</Link>
        </Button>
      </header>
      <main id="main" className="relative flex flex-1 justify-center px-4 pt-8 pb-16 sm:pt-16">
        <div className="w-full max-w-sm animate-fade-up">
          {done ? (
            <div role="status" className="space-y-4">
              <CheckCircle2 className="size-8 text-ok" aria-hidden />
              <h1 className="font-display text-2xl font-semibold tracking-tight">
                Studio is connected
              </h1>
              <p className="text-sm text-fg-2">
                Go back to Roblox Studio. The LuaFlow panel now works on {done.project} in{' '}
                {done.workspace}. You can disconnect it any time from Settings.
              </p>
              <Button asChild>
                <Link href="/app">Open the dashboard</Link>
              </Button>
            </div>
          ) : (
            <>
              <p className="font-mono text-2xs tracking-[0.14em] text-signal uppercase">
                Roblox Studio
              </p>
              <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">
                Connect the LuaFlow plugin
              </h1>
              <p className="mt-2 text-sm text-fg-2">
                Enter the code shown in Studio and choose which experience the plugin works on. It
                can then check scripts and ask the assistant as you.
              </p>
              {orgs.data && allowed.length === 0 ? (
                <p className="mt-8 text-sm text-warn">
                  {orgs.data.length === 0
                    ? 'Create a workspace first, then come back to this page.'
                    : 'Your role cannot connect Studio. Ask an owner or admin to change it.'}
                </p>
              ) : (
                <form onSubmit={onSubmit} className="mt-8 space-y-4">
                  <Field
                    label="Code from Studio"
                    htmlFor="studio-code"
                    error={lookupError ?? undefined}
                  >
                    <Input
                      id="studio-code"
                      value={code}
                      onChange={(event) => setCode(formatStudioCode(event.target.value))}
                      required
                      autoFocus={!code}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="BKFW-QPTM"
                      className="font-mono text-base tracking-[0.2em] uppercase"
                    />
                  </Field>
                  {pairing.data ? (
                    <p className="flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm hairline">
                      <MonitorSmartphone className="size-4 shrink-0 text-signal" aria-hidden />
                      <span className="min-w-0 truncate">
                        {pairing.data.placeName
                          ? `Studio with “${pairing.data.placeName}” open`
                          : 'A Studio session'}{' '}
                        is waiting.
                      </span>
                    </p>
                  ) : null}
                  {allowed.length > 1 ? (
                    <Field label="Workspace" htmlFor="studio-org">
                      <select
                        id="studio-org"
                        className={selectClass}
                        value={org?.org.id ?? ''}
                        onChange={(event) => {
                          setOrgId(event.target.value);
                          setProjectId(null);
                        }}
                      >
                        {allowed.map((item) => (
                          <option key={item.org.id} value={item.org.id}>
                            {item.org.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : null}
                  {projects.data && active.length === 0 ? (
                    <p className="text-sm text-fg-2">
                      This workspace has no experiences yet.{' '}
                      <Link
                        className="text-signal underline"
                        href={`/app/${org?.org.slug}/experiences`}
                      >
                        Add one
                      </Link>{' '}
                      and come back.
                    </p>
                  ) : (
                    <Field label="Experience" htmlFor="studio-project">
                      <select
                        id="studio-project"
                        className={selectClass}
                        value={project?.id ?? ''}
                        onChange={(event) => setProjectId(event.target.value)}
                        disabled={!projects.data}
                      >
                        {active.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <FormError message={actionError} />
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      disabled={!complete || !project || !pairing.data || approve.isPending}
                    >
                      {approve.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                      Connect
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      disabled={!pairing.data || deny.isPending}
                      onClick={() => deny.mutate()}
                    >
                      Not me
                    </Button>
                  </div>
                  <p className="text-xs text-fg-3">
                    Only connect a code you started yourself. LuaFlow never asks for your Roblox
                    password or cookie.
                  </p>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
