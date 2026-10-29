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
import { CodeInput } from '@/components/ui/code-input';
import { Field, Select } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formatStudioCode } from '@/lib/studio';
import { keys, useMe, useOrgs } from '@/lib/queries';

/** Select value for "add the open game as a new experience". */
const ADD_NEW = 'add-new';

/** Approves a sign-in code shown by the shipLua plugin in Roblox Studio. */
export function ConnectStudio() {
  const params = useSearchParams();
  const me = useMe();
  const orgs = useOrgs();
  const queryClient = useQueryClient();
  const allowed = (orgs.data ?? []).filter((item) => roleCan(item.role, 'studio.connect'));
  const [code, setCode] = useState(formatStudioCode(params.get('code') ?? ''));
  // The "Is this you?" prompt opens this page for the studio it was shown in.
  const [orgId, setOrgId] = useState<string | null>(params.get('org'));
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
  // The game open in Studio: connect to the experience that has it, or offer to add it.
  const openGame = pairing.data?.universeId ? pairing.data : null;
  const gameName = openGame?.game?.name ?? openGame?.placeName ?? 'the open game';
  const canAdd = Boolean(openGame && !openGame.match && org && roleCan(org.role, 'project.create'));
  const choice = projectId ?? openGame?.match?.id ?? (canAdd ? ADD_NEW : (active[0]?.id ?? null));
  const adding = choice === ADD_NEW && canAdd;
  const project = adding ? undefined : active.find((p) => p.id === choice);

  const approve = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org?.org.id}/studio/pairings/approve`, {
        method: 'POST',
        body: adding
          ? { userCode: code, addExperience: true }
          : { userCode: code, projectId: project?.id },
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: async () => {
      setDone({
        project: adding ? gameName : (project?.name ?? ''),
        workspace: org?.org.name ?? '',
      });
      await queryClient.invalidateQueries({ queryKey: ['orgs', org?.org.id, 'studio'] });
      await queryClient.invalidateQueries({ queryKey: keys.projects(org?.org.id ?? '') });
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
    if (complete && (project || adding)) {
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
                Go back to Roblox Studio. The shipLua panel now works on {done.project} in{' '}
                {done.workspace}. You can disconnect it any time from Settings.
              </p>
              <Button asChild>
                <Link href="/app">Open the dashboard</Link>
              </Button>
            </div>
          ) : (
            <>
              <p className="text-2xs font-medium text-fg-3">Roblox Studio</p>
              <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">
                Connect the shipLua plugin
              </h1>
              <p className="mt-2 text-sm text-fg-2">
                Enter the code shown in Studio and choose which experience the plugin works on. It
                can then check scripts and ask the assistant as you.
              </p>
              {orgs.data && allowed.length === 0 ? (
                <p className="mt-8 text-sm text-status-warn">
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
                    <CodeInput
                      id="studio-code"
                      groups={[4, 4]}
                      size="md"
                      numeric={false}
                      normalize={(raw) => formatStudioCode(raw).replace('-', '')}
                      value={code.replace('-', '')}
                      onChange={(raw) => setCode(formatStudioCode(raw))}
                      required
                      autoFocus={!code}
                      invalid={Boolean(lookupError)}
                      aria-describedby={lookupError ? 'studio-code-error' : undefined}
                    />
                  </Field>
                  {pairing.data ? (
                    <p className="flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm hairline">
                      <MonitorSmartphone className="size-4 shrink-0 text-fg-2" aria-hidden />
                      <span className="min-w-0 truncate">
                        {pairing.data.game
                          ? `Studio with ${pairing.data.game.name} open`
                          : pairing.data.placeName
                            ? `Studio with “${pairing.data.placeName}” open`
                            : 'A Studio session'}{' '}
                        is waiting.
                      </span>
                      {pairing.data.game?.iconUrl ? (
                        <img
                          src={pairing.data.game.iconUrl}
                          alt=""
                          className="ml-auto size-6 shrink-0 rounded"
                        />
                      ) : null}
                    </p>
                  ) : null}
                  {allowed.length > 1 ? (
                    <Field label="Workspace" htmlFor="studio-org">
                      <Select
                        id="studio-org"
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
                      </Select>
                    </Field>
                  ) : null}
                  {projects.data && active.length === 0 && !canAdd ? (
                    <p className="text-sm text-fg-2">
                      This workspace has no experiences yet.{' '}
                      <Link
                        className="text-fg underline"
                        href={`/app/${org?.org.slug}/experiences`}
                      >
                        Add one
                      </Link>{' '}
                      and come back.
                    </p>
                  ) : (
                    <Field label="Experience" htmlFor="studio-project">
                      <Select
                        id="studio-project"
                        value={choice ?? ''}
                        onChange={(event) => setProjectId(event.target.value)}
                        disabled={!projects.data}
                      >
                        {canAdd ? (
                          <option value={ADD_NEW}>Add {gameName} as a new experience</option>
                        ) : null}
                        {active.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  {openGame?.match ? (
                    <p className="text-xs text-fg-3">
                      {openGame.match.name} already has this game, so it’s picked for you.
                    </p>
                  ) : adding ? (
                    <p className="text-xs text-fg-3">
                      shipLua adds {gameName} to {org?.org.name} and connects Studio to it.
                    </p>
                  ) : pairing.data && !pairing.data.universeId ? (
                    <p className="text-xs text-fg-3">
                      This place isn’t published yet. Publish it once in Studio to add it as its own
                      experience.
                    </p>
                  ) : null}
                  <FormError message={actionError} />
                  {approve.error instanceof ApiError &&
                  approve.error.body.code === 'plan_limit_reached' &&
                  org ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/app/${org.org.slug}/billing`}>Upgrade to add more games</Link>
                    </Button>
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      disabled={
                        !complete || !(project || adding) || !pairing.data || approve.isPending
                      }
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
                    Only connect a code you started yourself. shipLua never asks for your Roblox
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
