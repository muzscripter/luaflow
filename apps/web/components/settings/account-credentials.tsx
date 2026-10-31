'use client';

import type { ChangeEmailResponse, SignInMethods } from '@luaflow/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { apiFetch } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { formText } from '@/lib/form';
import { keys, useMe } from '@/lib/queries';

/** Settings › Account: change the sign-in email or the password of this account. */
export function AccountCredentials() {
  const me = useMe();
  const methods = useQuery({
    queryKey: keys.signInMethods,
    queryFn: () => apiFetch<SignInMethods>('/auth/methods'),
  });
  const hasPassword = methods.data?.hasPassword ?? false;
  return (
    <section id="email-password" className="scroll-mt-16">
      <Panel
        title="Email and password"
        description={me.data ? `You sign in and get emails at ${me.data.user.email}.` : undefined}
      >
        <div className="space-y-6">
          <ChangeEmail hasPassword={hasPassword} />
          <div className="border-t border-line pt-6">
            {methods.isSuccess && !hasPassword ? (
              <p className="text-sm text-fg-2">
                This account has no password yet. Use “Forgot your password?” on the login page to
                add one.
              </p>
            ) : (
              <ChangePassword />
            )}
          </div>
        </div>
      </Panel>
    </section>
  );
}

function ChangeEmail({ hasPassword }: { hasPassword: boolean }) {
  const { csrfToken } = useOrg();
  const [open, setOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: (body: { newEmail: string; password?: string }) =>
      apiFetch<ChangeEmailResponse>('/auth/email/change', { method: 'POST', body, csrfToken }),
    onSuccess: (_data, body) => {
      setSentTo(body.newEmail);
      setOpen(false);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = formText(form, 'password');
    change.mutate({ newEmail: formText(form, 'newEmail'), ...(password ? { password } : {}) });
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {sentTo ? (
          <p role="status" className="text-sm text-ok">
            We sent a link to {sentTo}. Your email changes when you open it (within an hour). If
            that address already has a shipLua account, nothing is sent.
          </p>
        ) : null}
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Change email
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-fg-2">
        We send a link to the new address. Your email changes only after you open it, and we tell
        your current address when it does.
        {hasPassword
          ? null
          : ' Because this account signs in with Roblox, you need to have signed in within the last 15 minutes.'}
      </p>
      <Field label="New email" htmlFor="new-email">
        <Input id="new-email" name="newEmail" type="email" autoComplete="email" required />
      </Field>
      {hasPassword ? (
        <Field label="Current password" htmlFor="email-change-password">
          <Input
            id="email-change-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={change.isPending}>
          {change.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Send confirmation link
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <FormError message={change.isError ? errorMessage(change.error) : null} />
    </form>
  );
}

function ChangePassword() {
  const { csrfToken } = useOrg();
  const [open, setOpen] = useState(false);
  const [mismatch, setMismatch] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      apiFetch<void>('/auth/password/change', { method: 'POST', body, csrfToken }),
    onSuccess: () => setOpen(false),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = formText(form, 'newPassword');
    if (newPassword !== formText(form, 'confirmPassword')) {
      setMismatch('The new passwords do not match.');
      return;
    }
    setMismatch(null);
    change.mutate({ currentPassword: formText(form, 'currentPassword'), newPassword });
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {change.isSuccess ? (
          <p role="status" className="text-sm text-ok">
            Password changed. Other devices were signed out.
          </p>
        ) : null}
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Change password
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-fg-2">
        This device stays signed in. Every other device is signed out.
      </p>
      <Field label="Current password" htmlFor="current-password">
        <Input
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Field label="New password" htmlFor="new-password" hint="At least 12 characters.">
        <Input
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </Field>
      <Field label="New password again" htmlFor="confirm-password">
        <Input
          id="confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={change.isPending}>
          {change.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Change password
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <FormError message={mismatch ?? (change.isError ? errorMessage(change.error) : null)} />
    </form>
  );
}
