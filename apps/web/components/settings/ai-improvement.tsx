'use client';

import type { AiImprovementPrefsDto, AuthResponse } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';

/** Account-level opt-in for Brain investigation capture used to improve AI. Default off. */
export function AiImprovementSettings() {
  const { csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const prefs = useQuery({
    queryKey: ['auth', 'ai-improvement'],
    queryFn: () => apiFetch<AiImprovementPrefsDto>('/auth/ai-improvement'),
  });
  const update = useMutation({
    mutationFn: (optedIn: boolean) =>
      apiFetch<AiImprovementPrefsDto>('/auth/ai-improvement', {
        method: 'PATCH',
        body: { optedIn },
        csrfToken,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['auth', 'ai-improvement'], data);
      queryClient.setQueryData<AuthResponse | undefined>(keys.me, (current) =>
        current
          ? { ...current, user: { ...current.user, aiImprovementOptIn: data.optedIn } }
          : current,
      );
    },
  });

  return (
    <Panel
      title="AI improvement data"
      description="Optional. Off by default. Separate from the Terms and Data Use Policy."
    >
      {!prefs.data ? (
        <LoadingState />
      ) : (
        <div className="space-y-3">
          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={update.isPending ? Boolean(update.variables) : prefs.data.optedIn}
              disabled={update.isPending}
              onChange={(event) => update.mutate(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
            />
            <span>
              <span className="block text-sm text-fg">
                Help improve Brain with my opted-in investigations
              </span>
              <span className="block text-xs text-fg-3">{prefs.data.description}</span>
            </span>
          </label>
          <FormError
            message={
              update.error
                ? update.error instanceof ApiError
                  ? update.error.message
                  : 'Your change was not saved. Try again.'
                : null
            }
          />
        </div>
      )}
    </Panel>
  );
}
