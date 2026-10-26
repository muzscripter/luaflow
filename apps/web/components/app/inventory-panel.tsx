import type { InventoryDto } from '@luaflow/contracts';
import { Panel } from '@/components/ui/misc';
import { formatNumber } from '@/lib/format';

export function InventoryPanel({ inventory }: { inventory: InventoryDto }) {
  const { scripts, monetization, remotes, externalHosts } = inventory;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title="Scripts"
        description={`${formatNumber(inventory.instanceCount)} instances in the export`}
      >
        <dl className="grid grid-cols-3 gap-4">
          {[
            ['Server', scripts.server],
            ['Client', scripts.client],
            ['Modules', scripts.modules],
            ['Disabled', scripts.disabled],
            ['Total', scripts.total],
            ['Lines', scripts.linesOfCode],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-fg-3">{label}</dt>
              <dd className="mt-0.5 font-display text-xl font-semibold tabular-nums">
                {formatNumber(Number(value))}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Monetization" description="Found in the source, not read from Roblox">
        <dl className="space-y-3 text-sm">
          <Row label="Developer product IDs referenced">
            <IdList ids={monetization.developerProductIds} />
          </Row>
          <Row label="Game pass IDs referenced">
            <IdList ids={monetization.gamePassIds} />
          </Row>
          <Row label="Purchase prompts">
            {monetization.promptsProductPurchase ? 'Developer product prompts found' : 'None found'}
          </Row>
          <Row label="ProcessReceipt handlers">
            {monetization.receiptHandlers.length === 0 ? (
              <span className="text-fg-3">None</span>
            ) : (
              <ul className="space-y-0.5 font-mono text-xs">
                {monetization.receiptHandlers.map((handler) => (
                  <li key={`${handler.scriptPath}:${handler.line}`}>
                    {handler.scriptPath}:{handler.line}
                  </li>
                ))}
              </ul>
            )}
          </Row>
        </dl>
      </Panel>
      <Panel
        title="Remotes"
        description={`${remotes.length} RemoteEvent and RemoteFunction instances`}
      >
        {remotes.length === 0 ? (
          <p className="text-sm text-fg-3">None in this export.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto font-mono text-xs">
            {remotes.map((remote) => (
              <li key={remote.path} className="flex justify-between gap-4">
                <span className="truncate text-fg-2">{remote.path}</span>
                <span className="shrink-0 text-fg-3">{remote.className}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        title="External hosts"
        description="Domains referenced in scripts (HttpService targets and URLs)"
      >
        {externalHosts.length === 0 ? (
          <p className="text-sm text-fg-3">None referenced.</p>
        ) : (
          <ul className="space-y-1 font-mono text-xs text-fg-2">
            {externalHosts.map((host) => (
              <li key={host}>{host}</li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[200px_1fr]">
      <dt className="text-fg-3">{label}</dt>
      <dd className="min-w-0 text-fg-2">{children}</dd>
    </div>
  );
}

function IdList({ ids }: { ids: string[] }) {
  if (ids.length === 0) {
    return <span className="text-fg-3">None</span>;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {ids.map((id) => (
        <code key={id} className="rounded-sm bg-surface-3 px-1.5 py-0.5 font-mono text-2xs text-fg">
          {id}
        </code>
      ))}
    </span>
  );
}
