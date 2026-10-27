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
            <p className="text-xs text-fg-3">
              The command removes old LuaFlow copies, so the plugin never loads twice. Then restart
              Studio: close every Studio window and open it again. The ShipLua panel opens by
              itself the first time; after that it is under Plugins → Open ShipLua.
            </p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
              <span>Or download the file and move it into Studio’s Plugins folder.</span>
              <Button asChild size="sm">
                <a href={commands.download} download>
                  <Download aria-hidden />
                  ShipLua.rbxmx
                </a>
              </Button>
            </p>
            <p className="text-xs text-fg-3">
              Don’t open the downloaded file in Studio or drag it into a place: that adds it to the
              place as a model instead of installing it. In Studio, Plugins → Plugins Folder opens
              the right folder.
            </p>
            <p className="text-xs text-fg-3">
              In the panel, click Connect and allow HTTP requests when Studio asks. You approve the
              code it shows on this site, so no password or Roblox cookie goes through Studio.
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
                      <MonitorSmartphone className="size-4 shrink-0 text-fg-2" aria-hidden />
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
