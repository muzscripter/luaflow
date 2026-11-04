'use client';

import type { PasskeyOptionsResponse, PasskeySummary } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { passkeyCancelled } from '@/components/auth/passkey-sign-in';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys } from '@/lib/queries';
import { errorMessage } from '@/lib/api-errors';

/** Settings panel: add passkeys for this account, or remove them. */
export function PasskeysPanel() {
  const { csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const passkeys = useQuery({
    queryKey: keys.passkeys,
    queryFn: () => apiFetch<PasskeySummary[]>('/auth/passkeys'),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.passkeys });

  const add = useMutation({
    mutationFn: async () => {
      const { startRegistration } = await import('@simplewebauthn/browser');
      const { challengeId, options } = await apiFetch<PasskeyOptionsResponse>(
        '/auth/passkeys/register/options',
        { method: 'POST', body: {}, csrfToken },
      );
      const credential = await startRegistration({
        optionsJSON: options as unknown as Parameters<typeof startRegistration>[0]['optionsJSON'],
      });
      return apiFetch<PasskeySummary>('/auth/passkeys/register', {
        method: 'POST',
        body: { challengeId, name: name.trim() || 'Passkey', credential },
        csrfToken,
      });
    },
    onSuccess: () => {
      setError(null);
      setName('');
    },
    onError: (caught) => setError(passkeyCancelled(caught) ? null : message(caught)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/passkeys/${id}`, { method: 'DELETE', csrfToken }),
    onSuccess: () => setError(null),
    onError: (caught) => setError(message(caught)),
    onSettled: refresh,
  });

  return (
    <section id="passkeys" className="scroll-mt-16">
      <Panel
        title="Passkeys"
        description="Sign in with your fingerprint, face or device PIN instead of a password. A passkey also counts as two-step sign-in. Lost a device? Sign in with your email and password (or reset it by email) and remove its passkey here."
      >
        <FormError message={error} />
        <QueryState query={passkeys} loading={<LoadingState />}>
          {(data) => (
            <ul className="divide-y divide-line">
              {data.map((passkey) => {
                const busy = remove.isPending && remove.variables === passkey.id;
                return (
                  <li key={passkey.id} className="flex items-center gap-3 py-3 first:pt-0">
                    <KeyRound className="size-[18px] shrink-0 text-fg" aria-hidden />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="truncate text-fg">{passkey.name}</p>
                      <p className="text-xs text-fg-3">
                        Added {timeAgo(passkey.createdAt)}
                        {passkey.lastUsedAt ? `, last used ${timeAgo(passkey.lastUsedAt)}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => remove.mutate(passkey.id)}
                    >
                      {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                      Remove
                    </Button>
                  </li>
                );
              })}
              <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Input
                  aria-label="Passkey name"
                  placeholder="Name, e.g. Work laptop"
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={add.isPending}
                  onClick={() => add.mutate()}
                >
                  {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Add a passkey
                </Button>
              </li>
            </ul>
          )}
        </QueryState>
      </Panel>
    </section>
  );
}

function message(caught: unknown) {
  return errorMessage(caught);
}
