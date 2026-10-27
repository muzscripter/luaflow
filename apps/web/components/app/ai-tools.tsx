'use client';

import type {
  AgentTokenCreatedDto,
  AgentTokenDto,
  AgentTokenListDto,
  AgentTokenScopeDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Loader2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input, Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { formText } from '@/lib/form';

const tokensKey = (orgId: string) => ['orgs', orgId, 'agent-tokens'] as const;

const SCOPE_LABEL: Record<AgentTokenScopeDto, string> = {
  READ: 'Read only',
  DRAFT: 'Read and propose',
};

type ClientId = 'claude' | 'codex' | 'cursor' | 'vscode';

interface Step {
  /** What to do, in a sentence. */
  text: string;
  /** Copyable text for the step, built once the token exists. */
  code?: (url: string, secret: string) => string;
  codeLabel?: string;
}

interface Client {
  id: ClientId;
  name: string;
  description: string;
  method: string;
  steps: Step[];
  verify: string;
  trouble: string[];
}

const ENV_EXPORT = (secret: string) => `export SHIPLUA_TOKEN="${secret}"`;

/**
 * Setup for each client, written from that client's own MCP documentation (checked October 2026).
 * Every client connects over Streamable HTTP with a personal token in the Authorization header;
 * ShipLua does not offer OAuth sign-in for MCP yet.
 */
const CLIENTS: Client[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    description: 'Anthropic’s coding agent in your terminal.',
    method: 'One terminal command',
    steps: [
      {
        text: 'Run this in your terminal. It adds ShipLua to Claude Code with your token.',
        codeLabel: 'Claude Code command',
        code: (url, secret) =>
          `claude mcp add --transport http shiplua ${url} --header "Authorization: Bearer ${secret}"`,
      },
    ],
    verify: 'In Claude Code, type /mcp. ShipLua should be listed as connected.',
    trouble: [
      'If /mcp shows it failed, run the command again with a new token; revoked and expired tokens are refused.',
      'If the server is already added, remove it first with: claude mcp remove shiplua',
    ],
  },
  {
    id: 'codex',
    name: 'Codex',
    description: 'OpenAI’s coding agent, in the terminal or the IDE extension.',
    method: 'A block in config.toml',
    steps: [
      {
        text: 'Add this to ~/.codex/config.toml. Codex reads the token from an environment variable.',
        codeLabel: 'Codex config',
        code: (url) =>
          `[mcp_servers.shiplua]\nurl = "${url}"\nbearer_token_env_var = "SHIPLUA_TOKEN"`,
      },
      {
        text: 'Set the variable in your shell profile, then open a new terminal.',
        codeLabel: 'environment variable',
        code: (_url, secret) => ENV_EXPORT(secret),
      },
    ],
    verify: 'Run codex mcp list. ShipLua should be listed; ask Codex to call get_studio.',
    trouble: [
      'If Codex says the server needs a token, SHIPLUA_TOKEN is not set in the terminal Codex started from.',
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    description: 'The AI code editor.',
    method: 'Install link or mcp.json',
    steps: [
      {
        text: 'Set the token as an environment variable where Cursor starts, so it never sits in a file.',
        codeLabel: 'environment variable',
        code: (_url, secret) => ENV_EXPORT(secret),
      },
      {
        text: 'Then use the Add to Cursor button below, or put this in .cursor/mcp.json in your project (or ~/.cursor/mcp.json for every project).',
        codeLabel: 'Cursor mcp.json',
        code: (url) => JSON.stringify({ mcpServers: { shiplua: cursorServer(url) } }, null, 2),
      },
    ],
    verify: 'Open Cursor Settings, then MCP. ShipLua should show its tools with a green dot.',
    trouble: ['If Cursor shows an error, restart it from a terminal where SHIPLUA_TOKEN is set.'],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    description: 'Visual Studio Code with GitHub Copilot agent mode.',
    method: 'A .vscode/mcp.json file',
    steps: [
      {
        text: 'Create .vscode/mcp.json in your project with this. VS Code asks for the token the first time and keeps it in its secret storage.',
        codeLabel: 'VS Code mcp.json',
        code: (url) =>
          JSON.stringify(
            {
              servers: {
                shiplua: {
                  type: 'http',
                  url,
                  headers: { Authorization: 'Bearer ${input:shiplua-token}' },
                },
              },
              inputs: [
                {
                  type: 'promptString',
                  id: 'shiplua-token',
                  description: 'ShipLua token',
                  password: true,
                },
              ],
            },
            null,
            2,
          ),
      },
      {
        text: 'When VS Code asks for the ShipLua token, paste this.',
        codeLabel: 'token',
        code: (_url, secret) => secret,
      },
    ],
    verify: 'Run “MCP: List Servers” from the command palette. ShipLua should be running.',
    trouble: [
      'To enter a different token, run “MCP: Reset Cached Tools” and start the server again.',
    ],
  },
];

function cursorServer(url: string) {
  return { url, headers: { Authorization: 'Bearer ${env:SHIPLUA_TOKEN}' } };
}

/** Cursor's documented install link: the server config as base64 JSON. It holds no secret. */
function cursorInstallLink(url: string): string {
  const config = btoa(JSON.stringify(cursorServer(url)));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=shiplua&config=${encodeURIComponent(config)}`;
}

const tokenFor = (client: Client, tokens: AgentTokenDto[]) =>
  tokens.filter((token) => token.label.toLowerCase().startsWith(client.name.toLowerCase()));

function connectionText(client: Client, tokens: AgentTokenDto[]): string {
  const mine = tokenFor(client, tokens);
  const used = mine
    .map((token) => token.lastUsedAt)
    .filter((value): value is string => value !== null)
    .sort()
    .at(-1);
  if (used) return `Connected, last used ${timeAgo(used)}`;
  if (mine.length > 0) return 'Token made, not used yet';
  return 'Not connected';
}

function Setup({
  client,
  onClose,
  tokens,
}: {
  client: Client;
  onClose: () => void;
  tokens: AgentTokenDto[];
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
    if (!label) {
      setError(`Name it, for example “${client.name} on my laptop”.`);
      return;
    }
    create.mutate({ label, scope: formText(data, 'scope') === 'DRAFT' ? 'DRAFT' : 'READ' });
  }

  return (
    <div className="space-y-4 rounded-lg bg-surface-2 p-4 hairline">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-fg">Connect {client.name}</h3>
          <p className="mt-0.5 text-xs text-fg-3">
            {client.name} will see what you can see in {org.name}, and nothing in other studios.
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>

      {!created ? (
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
            Read only lets it read tasks, releases, events and findings. Read and propose also lets
            it propose tasks and plans, which wait for a person to accept them.
          </p>
        </form>
      ) : (
        <>
          <p className="text-xs text-warn">
            Copy the token now. ShipLua keeps only a fingerprint, so it is shown this once.
          </p>
          <ol className="space-y-3">
            {client.steps.map((step, index) => (
              <li key={step.text} className="space-y-1.5">
                <p className="text-sm text-fg-2">
                  <span className="mr-1.5 text-fg-3 tabular-nums">{index + 1}.</span>
                  {step.text}
                </p>
                {step.code ? (
                  <CopyBlock
                    label={step.codeLabel ?? 'setup'}
                    value={step.code(created.mcpUrl, created.secret)}
                  />
                ) : null}
              </li>
            ))}
          </ol>
          {client.id === 'cursor' ? (
            <Button asChild variant="secondary" size="sm">
              <a href={cursorInstallLink(created.mcpUrl)}>
                <ExternalLink aria-hidden />
                Add to Cursor
              </a>
            </Button>
          ) : null}
          <div className="rounded-md bg-bg-subtle p-3 text-sm hairline">
            <p className="text-fg-2">{client.verify}</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs">
              {live?.lastUsedAt ? (
                <>
                  <Check aria-hidden className="size-3.5 text-ok" />
                  <span className="text-fg">Connected. ShipLua saw its first call.</span>
                </>
              ) : (
                <>
                  <Loader2 aria-hidden className="size-3.5 animate-spin text-fg-3" />
                  <span className="text-fg-3">Waiting for {client.name} to call ShipLua…</span>
                </>
              )}
            </p>
          </div>
          <details className="text-xs text-fg-3">
            <summary className="cursor-pointer text-fg-2">If it does not connect</summary>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              {client.trouble.map((item) => (
                <li key={item}>{item}</li>
              ))}
              <li>The server address must be exactly {created.mcpUrl}</li>
              <li>
                Tokens stop working when revoked, when they expire, or when you leave the studio.
              </li>
              <li>A read-only token does not list the proposing tools.</li>
            </ul>
          </details>
          <div className="flex justify-end">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      )}
      <FormError message={error} />
    </div>
  );
}

/**
 * Connect Claude Code, Codex, Cursor or VS Code to ShipLua's MCP server with a personal token.
 * Tools read this studio as the member; proposals wait for a person.
 */
export function AiToolsPanel() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<ClientId | null>(null);
  const tokens = useQuery({
    queryKey: tokensKey(org.id),
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
    // While a setup is open, watch for the first call so the card can say it connected.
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
      <Panel
        title="AI tools"
        description="Let your coding agent read this studio’s tasks, releases, LiveOps events and Guardian findings while it works on your game. Anything it proposes waits for you."
      >
        <div className="space-y-5">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CLIENTS.map((c) => {
              const state = connectionText(c, items);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-expanded={open === c.id}
                    onClick={() => setOpen(open === c.id ? null : c.id)}
                    className={cn(
                      'flex h-full w-full flex-col rounded-lg bg-bg-subtle p-3.5 text-left hairline hover:bg-surface-2',
                      open === c.id && 'bg-surface-2 shadow-[0_0_0_1px_var(--color-accent)]',
                    )}
                  >
                    <span className="text-sm font-medium text-fg">{c.name}</span>
                    <span className="mt-0.5 text-xs text-fg-3">{c.description}</span>
                    <span className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-fg-2">{c.method}</span>
                      <span
                        className={cn(
                          'flex items-center gap-1',
                          state.startsWith('Connected') ? 'text-fg' : 'text-fg-3',
                        )}
                      >
                        {state.startsWith('Connected') ? (
                          <Check aria-hidden className="size-3.5 text-ok" />
                        ) : null}
                        {state}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {client ? (
            <Setup key={client.id} client={client} onClose={() => setOpen(null)} tokens={items} />
          ) : null}
          <QueryState query={tokens} loading={<LoadingState />}>
            {(data) =>
              data.items.length === 0 ? (
                <p className="text-sm text-fg-3">
                  Tokens are personal: a tool sees what you can see, and stops working if your role
                  changes or you leave the studio.
                </p>
              ) : (
                <div>
                  <h3 className="mb-1 text-xs text-fg-3">Your tokens</h3>
                  <ul className="divide-y divide-line border-t border-line">
                    {data.items.map((token) => (
                      <li key={token.id} className="flex items-center gap-3 py-3 last:pb-0">
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="flex items-center gap-2 text-fg">
                            <span className="truncate">{token.label}</span>
                            <Tag>{SCOPE_LABEL[token.scope]}</Tag>
                          </p>
                          <p className="text-xs text-fg-3">
                            {token.lastUsedAt
                              ? `Last used ${timeAgo(token.lastUsedAt)}`
                              : 'Not used yet'}
                            {`, expires ${formatDateTime(token.expiresAt)}`}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={revoke.isPending && revoke.variables === token.id}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Revoke “${token.label}”? The tool using it stops working at once.`,
                              )
                            ) {
                              revoke.mutate(token.id);
                            }
                          }}
                        >
                          Revoke
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            }
          </QueryState>
          <p className="text-xs text-fg-3">
            Sign-in with OAuth for MCP is not available yet, so every client uses a token you can
            revoke here.
          </p>
        </div>
      </Panel>
    </section>
  );
}
