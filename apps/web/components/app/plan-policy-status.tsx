'use client';

import type { PlanPolicyStatusDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrg } from './org-context';
import { apiFetch } from '@/lib/api';
import { FormError } from './form-error';

function usePlanPolicy() {
  const { org } = useOrg();
  return useQuery({
    queryKey: ['orgs', org.id, 'plan-policy'],
    queryFn: () => apiFetch<PlanPolicyStatusDto>(`/orgs/${org.id}/plan-policy`),
    refetchInterval: 30_000,
  });
}

export function PlanPolicyStatus() {
  const query = usePlanPolicy();
  if (!query.data) return null;
  return (
    <span
      className="max-w-40 truncate px-2 text-[11px] text-fg-3 sm:max-w-none"
      title={`${query.data.name} · ${query.data.modelName}`}
    >
      {query.data.name} · {query.data.modelName}
    </span>
  );
}

export function AutomationControls() {
  const { org, csrfToken, can } = useOrg();
  const client = useQueryClient();
  const query = usePlanPolicy();
  const save = useMutation({
    mutationFn: (body: { brain: boolean; monitoring: boolean }) =>
      apiFetch<PlanPolicyStatusDto>(`/orgs/${org.id}/automation`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: (data) => client.setQueryData(['orgs', org.id, 'plan-policy'], data),
  });
  if (!query.data) return null;
  const data = query.data;
  return (
    <fieldset
      className="space-y-3 rounded-md p-4 hairline"
      disabled={!can('org.update') || save.isPending}
    >
      <legend className="px-1 text-sm font-medium">Automation</legend>
      <p className="text-xs text-fg-3">
        You can pause either service. Your saved data and manual tools stay available.
      </p>
      {(['brain', 'monitoring'] as const).map((kind) => (
        <label key={kind} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={data[kind]}
            onChange={(event) =>
              save.mutate({
                brain: data.brain,
                monitoring: data.monitoring,
                [kind]: event.target.checked,
              })
            }
          />
          {kind === 'brain' ? 'Brain scheduled agents' : 'Background monitoring'}
        </label>
      ))}
      {save.error ? <FormError message={save.error.message} /> : null}
    </fieldset>
  );
}
