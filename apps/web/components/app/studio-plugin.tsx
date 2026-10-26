'use client';

import type { StudioTokenDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Download, MonitorSmartphone, Unplug } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel, Tag } from '@/components/ui/misc';
import { apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { installCommands } from '@/lib/studio';

const studioKey = (orgId: string) => ['orgs', orgId, 'studio'] as const;

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs text-fg-3">{label}</p>
      <div className="flex items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 hairline">
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{value}</code>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

/** Install instructions for the Studio plugin and the Studios signed in to this workspace. */
export function StudioPluginPanel() {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  const tokens = useQuery({
    queryKey: studioKey(org.id),
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${org.id}/studio/tokens`)).items,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/studio/tokens/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: studioKey(org.id) }),
  });
  const commands = origin ? installCommands(origin) : null;

  return (
    <Panel
      title="Roblox Studio plugin"
      description="Check scripts and ask the assistant from a panel inside Studio. Results land here too."
    >
      <div className="space-y-5">
        {commands ? (
          <div className="space-y-3">
            <CopyLine label="Windows (PowerShell)" value={commands.windows} />
            <CopyLine label="macOS (Terminal)" value={commands.mac} />
            <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
              <span>Or download the file and drop it in Studio’s Plugins folder.</span>
              <Button asChild size="sm">
                <a href={commands.download} download>
                  <Download aria-hidden />
                  LuaFlow.rbxmx
                </a>
              </Button>
            </p>
            <p className="text-xs text-fg-3">
              Restart Studio, click LuaFlow in the Plugins tab, then Connect. You approve the code
              it shows on this site, so no password or Roblox cookie goes through Studio.
            </p>
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-sm font-medium text-fg">Connected Studios</p>
          <QueryState
            query={tokens}
            loading={<LoadingState />}
            permission="view Studio connections"
          >
            {(items) =>
              items.length === 0 ? (
                <p className="text-sm text-fg-3">None yet.</p>
              ) : (
                <ul className="divide-y divide-line rounded-md hairline">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                      <MonitorSmartphone className="size-4 shrink-0 text-signal" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-fg">
                          {item.label} <span className="text-fg-3">→ {item.project.name}</span>
                        </p>
                        <p className="text-2xs text-fg-3">
                          {item.user.displayName}
                          {item.isMine ? ' (you)' : ''} · connected {timeAgo(item.createdAt)}
                          {item.lastUsedAt ? ` · used ${timeAgo(item.lastUsedAt)}` : ''}
                        </p>
                      </div>
                      {item.isMine || can('studio.manage') ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={revoke.isPending}
                          onClick={() => revoke.mutate(item.id)}
                          aria-label={`Disconnect ${item.label}`}
                        >
                          <Unplug aria-hidden />
                          Disconnect
                        </Button>
                      ) : (
                        <Tag>Member</Tag>
                      )}
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
        </div>
      </div>
    </Panel>
  );
}
