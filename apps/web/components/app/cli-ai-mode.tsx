'use client';

import type { AiModeDto, CliAiStatusDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { aiStatusKey } from '@/lib/ai-access';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

const MODE_LABEL: Record<AiModeDto, string> = { credits: 'shipLua credits', own: 'Your own key' };
/** Below this a credits-mode chat cannot start (MIN_START_CREDITS on the server). */
const LOW_CREDITS = 5;

/**
 * Where `shiplua chat` runs its AI: shipLua credits through our server (keys stay there), or the
 * member's own Anthropic key or AI CLI. The same setting as `shiplua ai use own|credits`.
 */
export function CliAiMode() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const key = aiStatusKey(org.id);
  const status = useQuery({
    queryKey: key,
    queryFn: () => apiFetch<CliAiStatusDto>(`/orgs/${org.id}/ai-mode`),
  });
  const save = useMutation({
    mutationFn: (mode: AiModeDto) =>
      apiFetch<CliAiStatusDto>(`/orgs/${org.id}/ai-mode`, {
        method: 'PUT',
        body: { mode },
        csrfToken,
      }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
  const data = status.data;
  if (!data) return null;
  // Individual has no shipLua-hosted AI: credits mode can't run, so it isn't offered.
  const hosted = data.hostedAi.allowed;
  const out = hosted && data.mode === 'credits' && data.credits.available < LOW_CREDITS;
  return (
    <div className="rounded-lg bg-bg-subtle p-3.5 text-sm hairline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id="cli-ai-mode" className="font-medium text-fg">
          AI in the shipLua CLI
        </span>
        <div role="group" aria-labelledby="cli-ai-mode" className="flex gap-1">
          {(['credits', 'own'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={data.mode === mode}
              disabled={save.isPending || (mode === 'credits' && !hosted)}
              onClick={() => save.mutate(mode)}
              className={cn(
                'inline-flex h-7 items-center rounded-md px-2.5 text-xs text-fg-2 transition-colors hover:text-fg',
                data.mode === mode ? 'bg-surface-3 text-fg hairline' : 'hover:bg-surface-2',
              )}
            >
              {MODE_LABEL[mode]}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-xs text-fg-3">
        {data.plan.name}
        {hosted ? ` · ${formatNumber(data.credits.available)} credits left` : ' · no hosted AI'}
        {hosted && data.credits.hardCap !== null
          ? ` · cap ${formatNumber(data.credits.hardCap)} a month`
          : ''}
        {data.mode === 'own'
          ? ' · shiplua chat uses ANTHROPIC_API_KEY or your AI CLI, no credits'
          : ''}
      </p>
      {!data.access.allowed && data.access.reason ? (
        <p className="mt-1.5 text-xs text-status-warn">{data.access.reason}</p>
      ) : !hosted && data.hostedAi.reason ? (
        <p className="mt-1.5 text-xs text-status-warn">{data.hostedAi.reason}</p>
      ) : null}
      {out ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-status-warn">
          Out of credits until {data.credits.periodEnd.slice(0, 10)}.
          <Button size="sm" variant="ghost" onClick={() => save.mutate('own')}>
            Switch to your own key
          </Button>
        </p>
      ) : null}
    </div>
  );
}
