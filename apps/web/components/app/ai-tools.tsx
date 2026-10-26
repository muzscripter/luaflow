'use client';

import type {
  AgentTokenCreatedDto,
  AgentTokenListDto,
  AgentTokenScopeDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';

const tokensKey = (orgId: string) => ['orgs', orgId, 'agent-tokens'] as const;

const SCOPE_LABEL: Record<AgentTokenScopeDto, string> = {
  READ: 'Read only',
  DRAFT: 'Read and propose tasks',
};

type ToolId = 'claude' | 'codex' | 'cursor';
const TOOLS: { id: ToolId; name: string; where: string }[] = [
  { id: 'claude', name: 'Claude Code', where: 'Run this in your terminal.' },
  { id: 'codex', name: 'Codex', where: 'Add this to ~/.codex/config.toml, then set the variable.' },
  { id: 'cursor', name: 'Cursor', where: 'Add this to .cursor/mcp.json in your project.' },
];

function snippet(tool: ToolId, url: string, secret: string): string {
  switch (tool) {
    case 'claude':
      return `claude mcp add --transport http shiplua ${url} --header "Authorization: Bearer ${secret}"`;
    case 'codex':
      return `[mcp_servers.shiplua]\nurl = "${url}"\nbearer_token_env_var = "SHIPLUA_TOKEN"\n\n# In your shell profile:\nexport SHIPLUA_TOKEN="${secret}"`;
    case 'cursor':
      return JSON.stringify(
        { mcpServers: { shiplua: { url, headers: { Authorization: `Bearer ${secret}` } } } },
        null,
        2,
      );
  }
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="rounded-md bg-bg-subtle p-3 pr-12 font-mono text-xs leading-5 break-all whitespace-pre-wrap text-fg hairline">
        {value}
      </pre>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Copy ${label}`}
        className="absolute top-1.5 right-1.5"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true));
        }}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      </Button>
    </div>
  );
}

/** The secret, shown once, with setup for each tool. */
function NewTokenSetup({ created, onDone }: { created: AgentTokenCreatedDto; onDone: () => void }) {
  const [tool, setTool] = useState<ToolId>('claude');
  const current = TOOLS.find((t) => t.id === tool)!;
  return (
    <div className="space-y-3 rounded-lg bg-surface-2 p-4 hairline">
      <div>
        <p className="text-sm font-medium text-fg">“{created.token.label}” is ready</p>
        <p className="mt-0.5 text-xs text-fg-3">
          Copy it now. ShipLua only stores a fingerprint, so this is the only time you can see it.
        </p>
      </div>
      <div
        role="tablist"
        aria-label="Set up"
        className="inline-flex h-8 rounded-md bg-bg-subtle p-0.5 hairline"
      >
        {TOOLS.map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={tool === option.id}
            onClick={() => setTool(option.id)}
            className={cn(
              'rounded-[5px] px-3 text-xs text-fg-3 hover:text-fg',
              tool === option.id && 'bg-surface-3 text-fg',
            )}
          >
            {option.name}
          </button>
        ))}
      </div>
      <p className="text-xs text-fg-2">{current.where}</p>
      <CopyBlock
        label={`${current.name} setup`}
        value={snippet(tool, created.mcpUrl, created.secret)}
      />
      <div className="flex justify-end">
        <Button type="button" variant="secondary" size="sm" onClick={onDone}>
          I’ve copied it
        </Button>
      </div>
    </div>
  );
}

/**
 * Personal tokens that let Claude Code, Codex and Cursor read this studio through the ShipLua MCP
 * server, and optionally propose tasks that wait for a person to accept them.
 */
export function AiToolsPanel() {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<AgentTokenCreatedDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canDraft = can('task.write');
  const tokens = useQuery({
    queryKey: tokensKey(org.id),
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
  });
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
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/agent-tokens/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: tokensKey(org.id) }),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const label = formText(data, 'label').trim();
    const scope: AgentTokenScopeDto = formText(data, 'scope') === 'DRAFT' ? 'DRAFT' : 'READ';
    if (!label) {
      setError('Name the tool, for example “Claude Code on my laptop”.');
      return;
    }
    create.mutate({ label, scope });
    event.currentTarget.reset();
  }

  return (
    <section id="ai-tools" className="scroll-mt-16">
      <Panel
        title="AI tools"
        description="Let Claude Code, Codex or Cursor read your tasks, releases and Guardian findings while they work on your code. Tasks they propose wait for you to accept them."
      >
        <div className="space-y-5">
          {created ? (
            <NewTokenSetup created={created} onDone={() => setCreated(null)} />
          ) : (
            <form
              onSubmit={onSubmit}
              className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end"
            >
              <Field label="Name" htmlFor="ai-tool-label">
                <Input
                  id="ai-tool-label"
                  name="label"
                  maxLength={100}
                  placeholder="Claude Code on my laptop"
                  autoComplete="off"
                />
              </Field>
              <Field label="Access" htmlFor="ai-tool-scope">
                <Select id="ai-tool-scope" name="scope" defaultValue="READ">
                  <option value="READ">{SCOPE_LABEL.READ}</option>
                  <option value="DRAFT" disabled={!canDraft}>
                    {SCOPE_LABEL.DRAFT}
                  </option>
                </Select>
              </Field>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Create token
              </Button>
            </form>
          )}
          <FormError message={error} />
          <QueryState query={tokens} loading={<LoadingState />}>
            {(data) =>
              data.items.length === 0 ? (
                <p className="text-sm text-fg-3">
                  No AI tools connected yet. Tokens are personal: a tool sees what you can see, and
                  stops working if your role changes or you leave the studio.
                </p>
              ) : (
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
                        onClick={() => revoke.mutate(token.id)}
                      >
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
        </div>
      </Panel>
    </section>
  );
}
