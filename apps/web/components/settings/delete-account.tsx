'use client';

import type { SignInMethods } from '@luaflow/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { useMe } from '@/lib/queries';

/**
 * Self-serve deletion. The server refuses while this person is the only owner of a studio that
 * still has other members, and it requires the password or a sign-in from the last 15 minutes.
 */
export function DeleteAccount() {
  const { csrfToken } = useOrg();
  const me = useMe();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const methods = useQuery({
    queryKey: ['auth', 'methods'],
    queryFn: () => apiFetch<SignInMethods>('/auth/methods'),
    enabled: confirming,
  });
  const remove = useMutation({
    mutationFn: (body: { confirmEmail: string; password?: string }) =>
      apiFetch<void>('/auth/account/deletion', { method: 'POST', body, csrfToken }),
    onSuccess: () => router.replace('/login'),
  });
  const error = remove.error instanceof ApiError ? remove.error.body.message : null;
  const email = me.data?.user.email ?? '';
  const hasPassword = methods.data?.hasPassword ?? true;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = formText(form, 'password');
    remove.mutate({
      confirmEmail: formText(form, 'confirmEmail'),
      ...(password ? { password } : {}),
    });
  }

  return (
    <Panel
      title="Delete account"
      description="Removes your sign-in, sessions, and Roblox connection tokens you granted. Studios you share are kept. If you are the only owner and other people are still members, make someone else an owner first."
    >
      {confirming ? (
        <form onSubmit={onSubmit} className="space-y-4">
          <FormError message={error} />
          <p className="text-sm text-fg-2">
            {hasPassword
              ? 'Enter your password. A stolen session cannot do this on its own.'
              : 'This account has no password. Sign in again, then delete it within 15 minutes.'}
          </p>
          <Field label="Type your email to confirm" htmlFor="delete-email">
            <Input
              id="delete-email"
              name="confirmEmail"
              type="email"
              autoComplete="off"
              required
              placeholder={email}
            />
          </Field>
          {hasPassword ? (
            <Field label="Password" htmlFor="delete-password">
              <Input
                id="delete-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
          ) : null}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="danger" disabled={remove.isPending}>
              {remove.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Delete my account
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
          Delete account
        </Button>
      )}
    </Panel>
  );
}
