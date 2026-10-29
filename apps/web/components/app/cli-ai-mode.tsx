'use client';

import type { AiModeDto, CliAiStatusDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

const MODE_LABEL: Record<AiModeDto, string> = { credits: 'shipLua credits', own: 'Your own key' };
/** Below this a credits-mode chat cannot start (MIN_START_CREDITS on the server). */
const LOW_CREDITS = 1;

/**
 * Where `shiplua chat` runs its AI: shipLua credits through our server (keys stay there), or the
 * member's own Anthropic key or AI CLI. The same setting as `shiplua ai use own|credits`.
 */
export function CliAiMode() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const key = ['orgs', org.id, 'ai-mode'] as const;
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
  const out = data.mode === 'credits' && data.credits.available < LOW_CREDITS;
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
              disabled={save.isPending}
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
        {data.plan.name} · {data.hostedModelName ?? data.hostedModel} ·{' '}
        {formatNumber(data.credits.available)} credits left
        {data.credits.hardCap !== null
          ? ` · cap ${formatNumber(data.credits.hardCap)} a month`
          : ''}
        {data.mode === 'own'
          ? ' · shiplua chat uses ANTHROPIC_API_KEY or your AI CLI, no credits'
          : ''}
      </p>
      {!data.access.allowed && data.access.reason ? (
        <p className="mt-1.5 text-xs text-warn">{data.access.reason}</p>
      ) : null}
      {out ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-warn">
          Out of credits until {data.credits.periodEnd.slice(0, 10)}.
          <Button size="sm" variant="ghost" onClick={() => save.mutate('own')}>
            Switch to your own key
          </Button>
        </p>
      ) : null}
    </div>
  );
}
