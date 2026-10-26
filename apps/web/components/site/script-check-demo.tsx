'use client';

import type { ScriptCheckResponse } from '@luaflow/contracts';
import { Loader2, Play, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SeverityBadge } from '@/components/ui/severity';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';

const EXAMPLE = `local MarketplaceService = game:GetService("MarketplaceService")
local Players = game:GetService("Players")

MarketplaceService.ProcessReceipt = function(receiptInfo)
\tlocal player = Players:GetPlayerByUserId(receiptInfo.PlayerId)
\tplayer.leaderstats.Coins.Value += 100
\treturn Enum.ProductPurchaseDecision.PurchaseGranted
end

game.ReplicatedStorage.Remotes.Reward.OnServerEvent:Connect(function(player, amount)
\tplayer.leaderstats.Coins.Value += amount
end)
`;

const CLASSES = ['Script', 'LocalScript', 'ModuleScript'] as const;

type State =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; result: ScriptCheckResponse }
  | { kind: 'error'; message: string };

export function ScriptCheckDemo() {
  const [source, setSource] = useState(EXAMPLE);
  const [scriptClass, setScriptClass] = useState<(typeof CLASSES)[number]>('Script');
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function run() {
    setState({ kind: 'running' });
    try {
      const result = await apiFetch<ScriptCheckResponse>('/public/script-check', {
        method: 'POST',
        body: { source, scriptClass },
      });
      setState({ kind: 'done', result });
    } catch (error) {
      setState({
        kind: 'error',
        message:
          error instanceof ApiError
            ? error.body.message
            : 'The checker could not be reached. Try again in a moment.',
      });
    }
  }

  return (
    <div className="grid overflow-hidden rounded-xl bg-surface hairline lg:grid-cols-2">
      <div className="flex min-w-0 flex-col border-b border-line lg:border-r lg:border-b-0">
        <div
          className="flex items-center gap-1 border-b border-line px-2 py-1.5"
          role="radiogroup"
          aria-label="Script type"
        >
          {CLASSES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={scriptClass === value}
              onClick={() => setScriptClass(value)}
              className={cn(
                'rounded-sm px-2 py-1 font-mono text-2xs text-fg-3 transition-colors hover:text-fg',
                scriptClass === value && 'bg-surface-3 text-fg hairline',
              )}
            >
              {value}
            </button>
          ))}
          <span className="ml-auto pr-1 font-mono text-2xs text-fg-3">
            {source.length.toLocaleString()} / 65,536
          </span>
        </div>
        <label htmlFor="script-check-source" className="sr-only">
          Luau source to check
        </label>
        <textarea
          id="script-check-source"
          value={source}
          onChange={(event) => setSource(event.target.value.slice(0, 65_536))}
          spellCheck={false}
          className="scrollbar-thin min-h-[320px] flex-1 resize-none bg-bg-subtle p-4 font-mono text-xs leading-5 text-fg-2 focus-visible:outline-none"
        />
        <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2.5">
          <p className="text-2xs text-fg-3">Checked in memory, never stored.</p>
          <Button
            variant="primary"
            onClick={() => void run()}
            disabled={state.kind === 'running' || !source.trim()}
          >
            {state.kind === 'running' ? <Loader2 className="animate-spin" /> : <Play />}
            Run checks
          </Button>
        </div>
      </div>

      <div className="min-w-0" aria-live="polite">
        {state.kind === 'idle' ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 p-8 text-center">
            <p className="text-sm text-fg-2">Paste a script, or run the example.</p>
            <p className="max-w-xs text-xs text-fg-3">
              The same Guardian rules that audit full places run here on a single script.
            </p>
          </div>
        ) : null}
        {state.kind === 'running' ? (
          <div className="space-y-3 p-4" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-md bg-surface-2" />
            ))}
          </div>
        ) : null}
        {state.kind === 'error' ? (
          <div
            role="alert"
            className="m-4 rounded-md bg-danger/10 p-4 text-sm text-danger hairline"
          >
            {state.message}
          </div>
        ) : null}
        {state.kind === 'done' ? (
          state.result.findings.length === 0 ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 p-8 text-center">
              <ShieldCheck className="size-6 text-ok" aria-hidden />
              <p className="text-sm text-fg">No issues found in this script.</p>
              <p className="max-w-xs text-xs text-fg-3">
                Some rules need the whole place (for example, missing purchase handlers). Upload a
                full export after signing up.
              </p>
            </div>
          ) : (
            <ul className="scrollbar-thin max-h-[420px] divide-y divide-line overflow-y-auto">
              {state.result.findings.map((finding, index) => (
                <li key={`${finding.ruleId}-${index}`} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    {finding.line ? (
                      <span className="font-mono text-2xs text-fg-3">line {finding.line}</span>
                    ) : null}
                    <span className="font-mono text-2xs text-fg-3">{finding.ruleId}</span>
                  </div>
                  <p className="text-sm font-medium">{finding.title}</p>
                  <p className="text-xs leading-5 text-fg-2">{finding.impact}</p>
                  <p className="text-xs leading-5 text-fg">
                    <span className="text-signal">Fix · </span>
                    {finding.recommendation.summary}
                  </p>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    </div>
  );
}
