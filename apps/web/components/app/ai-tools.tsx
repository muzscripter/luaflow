'use client';

import type {
  AgentTokenCreatedDto,
  AgentTokenDto,
  AgentTokenListDto,
  AgentTokenScopeDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { AutoTasksSetting } from '@/components/app/work-log';
import { CliAiMode } from '@/components/app/cli-ai-mode';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input, Select } from '@/components/ui/field';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { StatusDot, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { formText } from '@/lib/form';
import {
  CLIENTS,
  SHELL_LABEL,
  connectionOf,
  cursorInstallLink,
  installPrompt,
  installSteps,
  removeSteps,
  tokensFor,
  type Client,
  type ClientId,
  type Connection,
  type Shell,
  type Step,
} from '@/lib/mcp-setup';
import { AiSetupSteps } from '@/components/app/ai-setup-steps';
import { useConfirm } from '@/components/ui/confirm-dialog';

const tokensKey = (orgId: string) => ['orgs', orgId, 'agent-tokens'] as const;

const SCOPE_LABEL: Record<AgentTokenScopeDto, string> = {
  READ: 'Read only',
  DRAFT: 'Read and propose',
};

const SHELL_STORAGE_KEY = 'shiplua.ai-tools.shell';
/** How long "Test connection" waits for the tool's call before suggesting fixes. */
const TEST_TIMEOUT_MS = 2 * 60_000;
/** Calls are recorded at most once a minute, so a call this recent counts for a test. */
const TEST_SLACK_MS = 60_000;

/** PowerShell on Windows, a POSIX shell elsewhere. Remembered per browser. */
function useShell(): [Shell, (shell: Shell) => void] {
  const [shell, setShell] = useState<Shell>('unix');
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(SHELL_STORAGE_KEY);
    } catch {
      // Storage can be blocked; fall back to the platform.
    }
    if (saved === 'windows' || saved === 'unix') setShell(saved);
    else if (/Windows/i.test(navigator.userAgent)) setShell('windows');
  }, []);
  return [
    shell,
    (next) => {
      setShell(next);
      try {
        window.localStorage.setItem(SHELL_STORAGE_KEY, next);
      } catch {
        // Not remembered; still applies for this visit.
      }
    },
  ];
}

function connectionLabel(state: Connection): { text: string; tone: 'ok' | 'warn' | 'idle' } {
  switch (state.kind) {
    case 'stale':
      return { text: 'Still using a revoked token', tone: 'warn' };
    case 'connected':
      return { text: `Connected, last call ${timeAgo(state.usedAt)}`, tone: 'ok' };
    case 'waiting':
      return { text: 'Token made, no call yet', tone: 'idle' };
    case 'disconnected':
      return { text: 'Disconnected', tone: 'idle' };
    case 'none':
      return { text: 'Not connected', tone: 'idle' };
  }
}

function Steps({ steps, start = 1 }: { steps: Step[]; start?: number }) {
  return (
    <ol className="space-y-3">
      {steps.map((step, index) => (
        <li key={step.text} className="space-y-1.5">
          <p className="text-sm text-fg-2">
            <span className="mr-1.5 text-fg-3 tabular-nums">{index + start}.</span>
            {step.text}
          </p>
          {step.code ? <CopyBlock label={step.codeLabel ?? 'setup'} value={step.code} /> : null}
        </li>
      ))}
    </ol>
  );
}

function Callout({ tone, children }: { tone: 'warn' | 'plain'; children: ReactNode }) {
  return (
    <div
      className={cn(
        'space-y-3 rounded-md p-3 text-sm hairline',
        tone === 'warn' ? 'bg-status-warn/10' : 'bg-bg-subtle',
      )}
    >
      {children}
    </div>
  );
}

/**
 * Waits for the tool's next call. Calls are stored at most once a minute, so a call in the minute
 * before the button was pressed also counts.
 */
function TestConnection({ client, tokens }: { client: Client; tokens: AgentTokenDto[] }) {
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, [since]);
  const call = tokensFor(client, tokens)
    .filter((token) => token.status === 'ACTIVE' && token.lastUsedAt)
    .map((token) => token.lastUsedAt!)
    .find((usedAt) => since !== null && Date.parse(usedAt) >= since - TEST_SLACK_MS);

  if (since === null) {
    return (
      <Button type="button" variant="secondary" size="sm" onClick={() => setSince(Date.now())}>
        Test connection
      </Button>
    );
  }
  return (
    <div className="space-y-1.5 text-xs" role="status">
      {call ? (
        <p className="flex items-center gap-1.5">
          <Check aria-hidden className="size-3.5 text-ok" />
          <span className="text-fg">Working. shipLua got a call from {client.name}.</span>
        </p>
      ) : now - since > TEST_TIMEOUT_MS ? (
        <p className="text-fg-2">
          No call in two minutes. Check the steps under “If it does not connect”, then try again.{' '}
          <button type="button" className="underline" onClick={() => setSince(Date.now())}>
            Test again
          </button>
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-fg-3">
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
          Ask {client.name} to “call get_studio from shipLua”. Waiting for the call…
        </p>
      )}
    </div>
  );
}

function Trouble({ client, mcpUrl }: { client: Client; mcpUrl: string }) {
  return (
    <details className="text-xs text-fg-3">
      <summary className="cursor-pointer text-fg-2">If it does not connect</summary>
      <ul className="mt-1.5 list-disc space-y-1 pl-4">
        {client.trouble.map((item) => (
          <li key={item}>{item}</li>
        ))}
        <li>The server address must be exactly {mcpUrl}</li>
        <li>Tokens stop working when revoked, when they expire, or when you leave the studio.</li>
        <li>A read-only token does not list the proposing tools.</li>
      </ul>
    </details>
  );
}

export function CreateToken({
  client,
  shell,
  tokens,
  onDone,
}: {
  client: Client;
  shell: Shell;
  tokens: AgentTokenDto[];
  onDone: () => void;
}) {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<AgentTokenCreatedDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (body: { label: string; scope: AgentTokenScopeDto }) =>
      apiFetch<AgentTokenCreatedDto>(`/orgs/${org.id}/agent-tokens`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: (result) => {
      setCreated(result);
      setError(null);
    },
    onError: (caught) =>
      setError(caught instanceof ApiError ? caught.message : 'The token could not be created.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: tokensKey(org.id) }),
  });
  const live = created ? tokens.find((token) => token.id === created.token.id) : undefined;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const label = formText(data, 'label').trim();
    if (!label.toLowerCase().startsWith(client.name.toLowerCase())) {
      // The card finds its tokens by this prefix.
      setError(`Start the name with “${client.name}”, for example “${client.name} on my laptop”.`);
      return;
    }
    create.mutate({ label, scope: formText(data, 'scope') === 'DRAFT' ? 'DRAFT' : 'READ' });
  }

  if (!created) {
    return (
      <>
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
          <Field label="Token name" htmlFor="ai-tool-label">
            <Input
              id="ai-tool-label"
              name="label"
              maxLength={100}
              defaultValue={`${client.name} on my computer`}
              autoComplete="off"
            />
          </Field>
          <Field label="Access" htmlFor="ai-tool-scope">
            <Select id="ai-tool-scope" name="scope" defaultValue="READ">
              <option value="READ">{SCOPE_LABEL.READ}</option>
              <option value="DRAFT" disabled={!can('task.write')}>
                {SCOPE_LABEL.DRAFT}
              </option>
            </Select>
          </Field>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Create token
          </Button>
          <p className="text-xs text-fg-3 sm:col-span-3">
            Read only lets it read tasks, updates, events and findings. Read and propose also lets
            it propose tasks and plans, which wait for a person to accept them.
          </p>
        </form>
        <FormError message={error} />
      </>
    );
  }

  return (
    <>
      <p className="text-xs text-status-warn">
        Copy the token now. shipLua keeps only a fingerprint, so it is shown this once.
      </p>
      <Steps steps={installSteps(client.id, shell, created.mcpUrl, created.secret)} />
      {client.id === 'cursor' ? (
        <Button asChild variant="secondary" size="sm">
          <a href={cursorInstallLink(created.mcpUrl)}>
            <ExternalLink aria-hidden />
            Add to Cursor
          </a>
        </Button>
      ) : null}
      <details className="rounded-md bg-bg-subtle p-3 text-sm hairline">
        <summary className="cursor-pointer text-fg">
          Or paste one message and let {client.name} set itself up
        </summary>
        <div className="mt-2 space-y-2">
          <p className="text-xs text-fg-3">
            Paste this into {client.name} only. It holds your token, so don’t share it anywhere
            else; revoke the token here if it ever leaks.
          </p>
          <CopyBlock
            label="setup message"
            value={installPrompt(client.id, shell, created.mcpUrl, created.secret)}
          />
        </div>
      </details>
      <Callout tone="plain">
        <p className="text-fg-2">{client.verify}</p>
        <p className="flex items-center gap-1.5 text-xs" role="status">
          {live?.lastUsedAt ? (
            <>
              <Check aria-hidden className="size-3.5 text-ok" />
              <span className="text-fg">Connected. shipLua saw its first call.</span>
            </>
          ) : (
            <>
              <Loader2 aria-hidden className="size-3.5 animate-spin text-fg-3" />
              <span className="text-fg-3">Waiting for {client.name} to call shipLua…</span>
            </>
          )}
        </p>
      </Callout>
      <Trouble client={client} mcpUrl={created.mcpUrl} />
      <div className="flex justify-end">
        <Button type="button" variant="secondary" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </>
  );
}

function ClientPanel({
  client,
  shell,
  tokens,
  mcpUrl,
  onClose,
}: {
  client: Client;
  shell: Shell;
  tokens: AgentTokenDto[];
  mcpUrl: string;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const state = connectionOf(client, tokens);
  const [creating, setCreating] = useState(state.kind === 'none');
  const [disconnected, setDisconnected] = useState(false);
  const active = tokensFor(client, tokens).filter((token) => token.status === 'ACTIVE');
  const disconnect = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        await apiFetch(`/orgs/${org.id}/agent-tokens/${id}`, { method: 'DELETE', csrfToken });
      }
    },
    onSuccess: () => setDisconnected(true),
    onSettled: () => queryClient.invalidateQueries({ queryKey: tokensKey(org.id) }),
  });
  const remove = removeSteps(client.id, shell);

  let body: ReactNode;
  if (creating) {
    body = (
      <>
        {state.kind === 'stale' || state.kind === 'disconnected' ? (
          <Callout tone={state.kind === 'stale' ? 'warn' : 'plain'}>
            <p className="text-fg">
              Remove the old shipLua entry from {client.name} first, so it doesn’t keep sending a
              revoked token.
            </p>
            <Steps steps={remove} />
          </Callout>
        ) : null}
        <CreateToken
          client={client}
          shell={shell}
          tokens={tokens}
          onDone={() => setCreating(false)}
        />
      </>
    );
  } else if (disconnected) {
    body = (
      <Callout tone="plain">
        <p className="text-fg">
          {client.name} is disconnected: its token no longer works. Finish by taking shipLua out of{' '}
          {client.name}, so it stops trying.
        </p>
        <Steps steps={remove} />
      </Callout>
    );
  } else {
    body = (
      <>
        {state.kind === 'stale' ? (
          <Callout tone="warn">
            <p className="text-fg">
              {client.name} is still sending “{state.label}”, a token that no longer works (last try{' '}
              {timeAgo(state.rejectedAt)}). Remove the old entry, then connect again.
            </p>
            <Steps steps={remove} />
          </Callout>
        ) : null}
        {state.kind === 'connected' || state.kind === 'waiting' ? (
          <Callout tone="plain">
            <p className="text-fg-2">
              {state.kind === 'connected'
                ? `shipLua got a call from ${client.name} ${timeAgo(state.usedAt)}.`
                : `A token exists but ${client.name} hasn’t called shipLua with it yet.`}{' '}
              {client.verify}
            </p>
            <TestConnection client={client} tokens={tokens} />
          </Callout>
        ) : null}
        {state.kind === 'disconnected' ? (
          <p className="text-sm text-fg-2">Every {client.name} token here is revoked or expired.</p>
        ) : null}
        <Trouble client={client} mcpUrl={mcpUrl} />
        <div className="flex flex-wrap justify-end gap-2">
          {active.length > 0 ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={disconnect.isPending}
              onClick={() => {
                void confirm({
                  title: `Disconnect ${client.name}?`,
                  description: `Its ${active.length === 1 ? 'token stops' : `${active.length} tokens stop`} working at once.`,
                  confirmLabel: 'Disconnect',
                  tone: 'danger',
                }).then((ok) => {
                  if (ok) disconnect.mutate(active.map((token) => token.id));
                });
              }}
            >
              {disconnect.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Disconnect
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size="sm" onClick={() => setCreating(true)}>
            {active.length > 0 ? 'New token' : 'Connect again'}
          </Button>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-4 rounded-lg bg-surface-2 p-4 hairline">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-fg">
            {creating ? `Connect ${client.name}` : client.name}
          </h3>
          <p className="mt-0.5 text-xs text-fg-3">
            {client.name} sees what you can see in {org.name}, and nothing in other studios.
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      {body}
      {disconnect.isError ? (
        <FormError message="The token could not be revoked. Try again." />
      ) : null}
    </div>
  );
}

function ShellToggle({ shell, onChange }: { shell: Shell; onChange: (shell: Shell) => void }) {
  return (
    <div role="group" aria-labelledby="ai-tools-shell" className="flex gap-1">
      {(['windows', 'unix'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={shell === value}
          onClick={() => onChange(value)}
          className={cn(
            'inline-flex h-7 items-center rounded-md px-2.5 text-xs text-fg-2 transition-colors hover:text-fg',
            shell === value ? 'bg-surface-3 text-fg hairline' : 'hover:bg-surface-2',
          )}
        >
          {SHELL_LABEL[value]}
        </button>
      ))}
    </div>
  );
}

function tokenNote(token: AgentTokenDto): string {
  if (token.status !== 'ACTIVE') {
    const ended = token.status === 'REVOKED' ? `Revoked ${timeAgo(token.revokedAt!)}` : 'Expired';
    return token.lastRejectedAt
      ? `${ended}. A tool still sent it ${timeAgo(token.lastRejectedAt)}; remove it from that tool.`
      : `${ended}.`;
  }
  const used = token.lastUsedAt ? `Last used ${timeAgo(token.lastUsedAt)}` : 'Not used yet';
  return `${used}, expires ${formatDateTime(token.expiresAt)}`;
}

/**
 * Connect Claude Code, Codex, Cursor or VS Code to shipLua's MCP server with a personal token.
 * Tools read this studio as the member; proposals wait for a person.
 */
export function AiToolsPanel() {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<ClientId | null>(null);
  const [shell, setShell] = useShell();
  const tokens = useQuery({
    queryKey: tokensKey(org.id),
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
    // While a client is open, watch for calls so the card can say it connected. The setup steps
    // above poll on their own schedule and stop after five minutes.
    refetchInterval: open ? 4000 : false,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/agent-tokens/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: tokensKey(org.id) }),
  });
  const items = tokens.data?.items ?? [];
  const client = CLIENTS.find((c) => c.id === open);

  return (
    <section id="ai-tools" className="scroll-mt-16">
      <CollapsiblePanel
        foldKey={`lf:panel-folded:${org.id}:ai-tools`}
        title="AI tools"
        description="Let your coding agent read this studio’s tasks, updates, LiveOps events and code review findings while it works on your game. Anything it proposes waits for you."
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
            <span id="ai-tools-shell">Commands for</span>
            <ShellToggle shell={shell} onChange={setShell} />
          </div>
          <AiSetupSteps
            shell={shell}
            tokens={items}
            renderToken={(c) => (
              <CreateToken
                key={c.id}
                client={c}
                shell={shell}
                tokens={items}
                onDone={() => void queryClient.invalidateQueries({ queryKey: tokensKey(org.id) })}
              />
            )}
          />
          <details className="rounded-lg hairline">
            <summary className="cursor-pointer px-3.5 py-3 text-sm font-medium text-fg">
              Advanced: tokens, own key, all tools
            </summary>
            <div className="space-y-5 p-3.5 pt-1">
              <CliAiMode />
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CLIENTS.map((c) => {
                  const state = connectionLabel(connectionOf(c, items));
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-expanded={open === c.id}
                        onClick={() => setOpen(open === c.id ? null : c.id)}
                        className={cn(
                          'flex h-full w-full flex-col rounded-lg bg-bg-subtle p-3.5 text-left hairline transition-[box-shadow,background-color] duration-200 hover:bg-surface-2',
                          'hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_35%,transparent),0_8px_20px_-12px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]',
                          'focus-visible:shadow-[0_0_0_1px_var(--color-accent)] motion-reduce:transition-none',
                          open === c.id &&
                            'bg-surface-2 shadow-[0_0_0_1px_var(--color-accent),0_8px_20px_-12px_color-mix(in_srgb,var(--color-accent)_40%,transparent)]',
                        )}
                      >
                        <span className="text-sm font-medium text-fg">{c.name}</span>
                        <span className="mt-0.5 text-xs text-fg-3">{c.description}</span>
                        <span className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-fg-2">{c.method}</span>
                          <span
                            className={cn(
                              'flex items-center gap-1.5',
                              state.tone === 'ok' && 'text-fg',
                              state.tone === 'warn' && 'text-status-warn',
                              state.tone === 'idle' && 'text-fg-3',
                            )}
                          >
                            <StatusDot tone={state.tone} />
                            {state.text}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {client && tokens.data ? (
                <ClientPanel
                  key={client.id}
                  client={client}
                  shell={shell}
                  tokens={items}
                  mcpUrl={tokens.data.mcpUrl}
                  onClose={() => setOpen(null)}
                />
              ) : null}
              <QueryState query={tokens} loading={<LoadingState />}>
                {(data) =>
                  data.items.length === 0 ? (
                    <p className="text-sm text-fg-3">
                      Tokens are personal: a tool sees what you can see, and stops working if your
                      role changes or you leave the studio.
                    </p>
                  ) : (
                    <div>
                      <h3 className="mb-1 text-xs text-fg-3">Your tokens</h3>
                      <ul className="divide-y divide-line border-t border-line">
                        {data.items.map((token) => (
                          <li key={token.id} className="flex items-center gap-3 py-3 last:pb-0">
                            <div className="min-w-0 flex-1 text-sm">
                              <p className="flex items-center gap-2 text-fg">
                                <span
                                  className={cn(
                                    'truncate',
                                    token.status !== 'ACTIVE' && 'text-fg-3',
                                  )}
                                >
                                  {token.label}
                                </span>
                                <Tag>
                                  {token.status === 'ACTIVE'
                                    ? SCOPE_LABEL[token.scope]
                                    : token.status === 'REVOKED'
                                      ? 'Revoked'
                                      : 'Expired'}
                                </Tag>
                              </p>
                              <p
                                className={cn(
                                  'text-xs',
                                  token.status !== 'ACTIVE' && token.lastRejectedAt
                                    ? 'text-status-warn'
                                    : 'text-fg-3',
                                )}
                              >
                                {tokenNote(token)}
                              </p>
                            </div>
                            {token.status === 'ACTIVE' ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={revoke.isPending && revoke.variables === token.id}
                                onClick={() => {
                                  void confirm({
                                    title: `Revoke “${token.label}”?`,
                                    description:
                                      'The tool using it stops working at once. Remove shipLua from that tool too.',
                                    confirmLabel: 'Revoke',
                                    tone: 'danger',
                                  }).then((ok) => {
                                    if (ok) revoke.mutate(token.id);
                                  });
                                }}
                              >
                                Revoke
                              </Button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                }
              </QueryState>
              <div>
                <h3 className="mb-1 text-xs text-fg-3">Work log</h3>
                <p className="mb-2 text-sm text-fg-3">
                  With a token that can propose, your agent logs what you ask it to do on the Work
                  log page, so you can resume or archive it later.
                </p>
                <AutoTasksSetting />
              </div>
              <p className="text-xs text-fg-3">
                Sign-in with OAuth for MCP is not available yet, so every client uses a token you
                can revoke here. Revoking stops the token at once; to tidy up, also remove shipLua
                from the tool (open its card for the steps).
              </p>
            </div>
          </details>
        </div>
      </CollapsiblePanel>
    </section>
  );
}
