import type { ReactNode } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { cn } from '@/lib/cn';

/**
 * Static product fragments for the homepage. Each mirrors a real screen or report shape in the
 * app; numbers in illustrative charts are labelled as examples.
 */

function Frame({
  title,
  meta,
  children,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn('overflow-hidden rounded-xl bg-surface hairline', className)}>
      <figcaption className="flex h-10 items-center justify-between gap-3 border-b border-line px-4">
        <span className="truncate text-[13px] text-fg">{title}</span>
        {meta ? (
          <span className="hidden shrink-0 font-mono text-2xs text-fg-3 sm:inline">{meta}</span>
        ) : null}
      </figcaption>
      {children}
    </figure>
  );
}

/** Security: how a client value reaches game state, step by step. */
export function RemoteTrace() {
  const steps = [
    {
      at: 'Client',
      code: 'Remotes.AddCoins:FireServer(1e9)',
      note: 'Any value the exploiter chooses',
      tone: 'text-fg-3',
    },
    {
      at: 'ShopServer:14',
      code: 'AddCoins.OnServerEvent:Connect(function(player, amount)',
      note: 'No type, range or rate check',
      tone: 'text-sev-high',
    },
    {
      at: 'ShopServer:15',
      code: 'player.leaderstats.Coins.Value += amount',
      note: 'Writes currency directly',
      tone: 'text-sev-critical',
    },
  ];
  return (
    <Frame title="Remote trace · AddCoins" meta="security.remote-trusts-client-value">
      <ol className="relative px-4 py-5">
        <span aria-hidden className="absolute top-8 bottom-8 left-[22px] w-px bg-line-strong" />
        {steps.map((step) => (
          <li key={step.at} className="relative grid grid-cols-[14px_minmax(0,1fr)] gap-3 py-2.5">
            <span
              aria-hidden
              className="mt-1.5 size-[9px] rounded-full bg-surface ring-1 ring-fg-3"
            />
            <div className="min-w-0">
              <p className="text-2xs text-fg-3">{step.at}</p>
              <p className="mt-0.5 truncate font-mono text-xs text-fg">{step.code}</p>
              <p className={cn('mt-0.5 text-xs', step.tone)}>{step.note}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="border-t border-line px-4 py-3 text-xs leading-5 text-fg-2">
        <span className="text-fg">Fix:</span> check{' '}
        <code className="font-mono text-fg">typeof(amount) == &quot;number&quot;</code>, clamp it,
        and grant from a server-side price table instead.
      </div>
    </Frame>
  );
}

/** Reliability: every DataStore call with the protections it has. */
export function DataSaveReport() {
  const rows: [string, string, boolean, boolean, boolean][] = [
    ['GetAsync', 'PlayerData:22', true, true, false],
    ['SetAsync', 'PlayerData:41', false, false, false],
    ['UpdateAsync', 'Leaderboard:9', true, false, true],
    ['RemoveAsync', 'Admin:63', true, true, true],
  ];
  const mark = (ok: boolean) =>
    ok ? <span className="text-fg-2">yes</span> : <span className="text-sev-medium">no</span>;
  return (
    <Frame title="Data stores · 4 calls in 3 scripts" meta="reliability">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[440px] text-left text-xs">
          <thead className="text-2xs text-fg-3">
            <tr className="border-b border-line">
              <th className="px-4 py-2 font-medium">Call</th>
              <th className="px-4 py-2 font-medium">Where</th>
              <th className="px-4 py-2 font-medium">pcall</th>
              <th className="px-4 py-2 font-medium">Retry</th>
              <th className="px-4 py-2 font-medium">Session lock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.map(([call, where, pcall, retry, lock]) => (
              <tr key={where}>
                <td className="px-4 py-2.5 font-mono text-fg">{call}</td>
                <td className="px-4 py-2.5 font-mono text-fg-3">{where}</td>
                <td className="px-4 py-2.5">{mark(pcall)}</td>
                <td className="px-4 py-2.5">{mark(retry)}</td>
                <td className="px-4 py-2.5">{mark(lock)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-3 text-xs leading-5 text-fg-2">
        <span className="text-fg">PlayerData:41</span> overwrites saves with SetAsync and has no
        session lock. A player who rejoins quickly can lose progress.
      </p>
    </Frame>
  );
}

/** Monetization: the receipt handler before and after. */
export function ReceiptFix() {
  return (
    <Frame title="ProcessReceipt grants before saving" meta="monetization">
      <div className="space-y-3 p-3 sm:p-4">
        <CodeBlock
          label="Now · Receipts:6"
          startLine={4}
          highlight={6}
          lines={[
            'MarketplaceService.ProcessReceipt = function(info)',
            '\tlocal player = Players:GetPlayerByUserId(info.PlayerId)',
            '\tplayer.leaderstats.Coins.Value += 100',
            '\treturn Enum.ProductPurchaseDecision.PurchaseGranted',
            'end',
          ]}
        />
        <CodeBlock
          label="After the fix"
          startLine={4}
          lines={[
            'local ok = pcall(grantAndSave, info.PlayerId, info.PurchaseId)',
            'if not ok then',
            '\treturn Enum.ProductPurchaseDecision.NotProcessedYet',
            'end',
            'return Enum.ProductPurchaseDecision.PurchaseGranted',
          ]}
        />
      </div>
    </Frame>
  );
}

/** Game health: server memory by server age, the leak shape. Example numbers. */
export function MemoryByAge() {
  const bars: [string, number][] = [
    ['0–1h', 1120],
    ['1–3h', 1240],
    ['3–6h', 1390],
    ['6–12h', 1530],
    ['12–24h', 1680],
    ['24h+', 1830],
  ];
  const max = 2000;
  return (
    <Frame title="Server memory by server age" meta="example">
      <div className="px-4 pt-4 pb-3">
        <div
          className="flex h-36 items-end gap-2"
          role="img"
          aria-label="Average server memory rises from 1,120 MB in the first hour to 1,830 MB after 24 hours"
        >
          {bars.map(([label, value], i) => (
            <div key={label} className="flex h-full flex-1 flex-col justify-end">
              <div
                className={cn('rounded-t-[3px]', i === bars.length - 1 ? 'bg-fg-2' : 'bg-fg-4')}
                style={{ height: `${(value / max) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          {bars.map(([label]) => (
            <span key={label} className="flex-1 text-center font-mono text-2xs text-fg-3">
              {label}
            </span>
          ))}
        </div>
      </div>
      <p className="border-t border-line px-4 py-3 text-xs leading-5 text-fg-2">
        <span className="text-sev-high">High</span> · Servers older than 24h use 1.63× the memory of
        new ones. Memory that never comes back down usually means a leak.
      </p>
    </Frame>
  );
}

/** The Studio plugin dock, as it looks after signing in. */
export function PluginDock() {
  return (
    <div className="overflow-hidden rounded-xl bg-[#1e1e21] text-[13px] shadow-pop">
      <div className="flex h-8 items-center justify-between bg-[#2a2a2e] px-3 text-xs text-fg-2">
        <span>shipLua</span>
        <span aria-hidden className="text-fg-4">
          ×
        </span>
      </div>
      <div className="space-y-3 p-3">
        <div>
          <p className="font-medium text-fg">Pet Tycoon</p>
          <p className="text-xs text-fg-3">Northwind Studio · Alex</p>
        </div>
        <div className="flex gap-1">
          <span className="rounded-[4px] bg-fg px-2 py-1 text-xs text-bg">Check scripts</span>
          <span className="rounded-[4px] bg-[#2a2a2e] px-2 py-1 text-xs text-fg-2">Ask</span>
        </div>
        <div className="rounded-md bg-[#2a2a2e] p-2.5">
          <p className="text-xs font-medium text-fg">3 problems found</p>
          <p className="text-2xs text-fg-3">
            48 scripts checked · 1 new · 2 fixed since last check
          </p>
        </div>
        {[
          ['CRITICAL', 'Remote lets players add coins', 'ShopServer:14'],
          ['HIGH', 'Save can overwrite newer data', 'PlayerData:41'],
        ].map(([sev, title, where]) => (
          <div key={where} className="rounded-md bg-[#2a2a2e] p-2.5">
            <p
              className={cn(
                'text-2xs font-semibold',
                sev === 'CRITICAL' ? 'text-sev-critical' : 'text-sev-high',
              )}
            >
              {sev}
            </p>
            <p className="text-xs text-fg">{title}</p>
            <p className="mt-1.5 inline-block rounded-[4px] bg-[#38383d] px-1.5 py-0.5 text-2xs text-fg-2">
              Open {where}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
