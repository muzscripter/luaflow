'use client';

import type { CliLoginInfo } from '@luaflow/contracts';
import { roleCan } from '@luaflow/policy';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader2, SquareTerminal, XCircle } from 'lucide-react';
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
import { useMe, useOrgs } from '@/lib/queries';

const OS_NAMES: Record<string, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

function minutesAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return minutes === 0 ? 'just now' : minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
}

/** "Is this you?": approves a sign-in code shown by `shiplua` in a terminal. */
export function ApproveCli() {
  const params = useSearchParams();
  const me = useMe();
  const orgs = useOrgs();
  const allowed = (orgs.data ?? []).filter((item) => roleCan(item.role, 'task.read'));
  const [code, setCode] = useState(formatStudioCode(params.get('code') ?? ''));
  const [orgId, setOrgId] = useState<string | null>(params.get('org'));
  const [done, setDone] = useState<'approved' | 'denied' | null>(null);

  const org = allowed.find((item) => item.org.id === orgId) ?? allowed[0];
  const complete = /^[A-Z]{4}-[A-Z]{4}$/.test(code);
  const login = useQuery({
    queryKey: ['cli-login', org?.org.id, code],
    queryFn: async () =>
      (await apiFetch<{ login: CliLoginInfo }>(`/orgs/${org?.org.id}/cli/logins/${code}`)).login,
    enabled: Boolean(org) && complete && done === null,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: (decision: 'approve' | 'deny') =>
      apiFetch(`/orgs/${org?.org.id}/cli/logins/${code}/${decision}`, {
        method: 'POST',
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: (_data, decision) => setDone(decision === 'approve' ? 'approved' : 'denied'),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (login.data) decide.mutate('approve');
  }

  const lookupError =
    login.error instanceof ApiError
      ? login.error.body.message
      : login.error
        ? 'Something went wrong.'
        : null;
  const actionError = decide.error instanceof ApiError ? decide.error.body.message : null;
  const device = login.data
    ? [login.data.deviceName, login.data.os ? OS_NAMES[login.data.os] : null]
        .filter(Boolean)
        .join(' · ') || 'A terminal'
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
          {done === 'approved' ? (
            <div role="status" className="space-y-4">
              <CheckCircle2 className="size-8 text-ok" aria-hidden />
              <h1 className="font-display text-2xl font-semibold tracking-tight">
                The CLI is signed in
              </h1>
              <p className="text-sm text-fg-2">
                You can go back to your terminal. shipLua works there as you in {org?.org.name}.
                Sign it out with <code className="font-mono">shiplua logout</code>, or revoke it in
                Settings › AI tools.
              </p>
              <Button asChild>
                <Link href="/app">Open the dashboard</Link>
              </Button>
            </div>
          ) : done === 'denied' ? (
            <div role="status" className="space-y-4">
              <XCircle className="size-8 text-fg-3" aria-hidden />
              <h1 className="font-display text-2xl font-semibold tracking-tight">
                Sign-in turned down
              </h1>
              <p className="text-sm text-fg-2">
                Nothing was connected. If you didn’t start this, you don’t need to do anything else.
              </p>
            </div>
          ) : (
            <>
              <p className="text-2xs font-medium text-fg-3">shipLua CLI</p>
              <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">
                Is this you?
              </h1>
              <p className="mt-2 text-sm text-fg-2">
                A terminal asked to sign in to shipLua as you. Approve it only if the code matches
                the one in your terminal.
              </p>
              {orgs.data && allowed.length === 0 ? (
                <p className="mt-8 text-sm text-status-warn">
                  {orgs.data.length === 0 ? (
                    <>
                      Create a workspace first, then run <code className="font-mono">shiplua</code>{' '}
                      again.
                    </>
                  ) : (
                    'Your role cannot sign in the CLI. Ask an owner or admin to change it.'
                  )}
                </p>
              ) : (
                <form onSubmit={onSubmit} className="mt-8 space-y-4">
                  <Field
                    label="Code from your terminal"
                    htmlFor="cli-code"
                    error={lookupError ?? undefined}
                  >
                    <CodeInput
                      id="cli-code"
                      groups={[4, 4]}
                      size="md"
                      numeric={false}
                      normalize={(raw) => formatStudioCode(raw).replace('-', '')}
                      value={code.replace('-', '')}
                      onChange={(raw) => setCode(formatStudioCode(raw))}
                      required
                      autoFocus={!code}
                      invalid={Boolean(lookupError)}
                      aria-describedby={lookupError ? 'cli-code-error' : undefined}
                    />
                  </Field>
                  {login.data ? (
                    <p
                      role="status"
                      className="flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm hairline"
                    >
                      <SquareTerminal className="size-4 shrink-0 text-fg-2" aria-hidden />
                      <span className="min-w-0 truncate">
                        {device}, asked {minutesAgo(login.data.createdAt)}
                        {login.data.cliVersion ? ` (CLI ${login.data.cliVersion})` : ''}
                      </span>
                    </p>
                  ) : null}
                  {allowed.length > 1 ? (
                    <Field label="Workspace" htmlFor="cli-org">
                      <Select
                        id="cli-org"
                        value={org?.org.id ?? ''}
                        onChange={(event) => setOrgId(event.target.value)}
                      >
                        {allowed.map((item) => (
                          <option key={item.org.id} value={item.org.id}>
                            {item.org.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  <FormError message={actionError} />
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      disabled={!login.data || decide.isPending}
                    >
                      {decide.isPending && decide.variables === 'approve' ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : null}
                      Yes, sign in
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      disabled={!login.data || decide.isPending}
                      onClick={() => decide.mutate('deny')}
                    >
                      Not me
                    </Button>
                  </div>
                  <p className="text-xs text-fg-3">
                    The CLI gets a personal token for this workspace with your role. shipLua never
                    asks for your Roblox password or cookie.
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
