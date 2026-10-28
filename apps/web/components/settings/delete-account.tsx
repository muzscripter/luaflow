'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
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
 * Self-serve erasure. Roblox connections this person granted are revoked so they stop holding
 * a slot on the OAuth app. Studio work they shared stays, with their name replaced.
 */
export function DeleteAccount() {
  const { csrfToken } = useOrg();
  const me = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const email = me.data?.user.email ?? '';
  const remove = useMutation({
    mutationFn: (body: { confirmEmail: string; password?: string }) =>
      apiFetch<void>('/auth/account/deletion', { method: 'POST', body, csrfToken }),
    onSuccess: () => {
      queryClient.clear();
      router.replace('/login');
    },
  });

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
    <Panel title="Delete account" description="This removes your personal data and signs you out.">
      {confirming ? (
        <form onSubmit={onSubmit} className="space-y-3">
          <p className="text-sm text-fg-2">
            Your name, email, password, sign-in sessions and two-step secret are erased. Roblox
            connections you granted are revoked and removed, including the tokens ShipLua stored, so
            they no longer use a slot on the Roblox app. Work you shared with a studio stays, shown
            as Deleted user. If you are the only owner of a studio that still has other people,
            transfer ownership first. A live subscription has to be canceled first.
          </p>
          <Field label={`Type ${email} to confirm`} htmlFor="delete-email">
            <Input id="delete-email" name="confirmEmail" type="email" autoComplete="off" required />
          </Field>
          <Field
            label="Password"
            htmlFor="delete-password"
            hint="Required if you sign in with a password."
          >
            <Input
              id="delete-password"
              name="password"
              type="password"
              autoComplete="current-password"
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={remove.isPending}>
              Delete my account
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
          <FormError
            message={remove.error instanceof ApiError ? remove.error.body.message : null}
          />
        </form>
      ) : (
        <Button variant="danger" onClick={() => setConfirming(true)}>
          Delete account
        </Button>
      )}
    </Panel>
  );
}
