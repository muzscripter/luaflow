'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { useFragmentToken } from '@/lib/fragment-token';
import { errorMessage } from '@/lib/api-errors';

export default function ResetPasswordPage() {
  const token = useFragmentToken();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = formText(form, 'password');
    if (password !== formText(form, 'confirm')) {
      setFieldError('The passwords don’t match.');
      return;
    }
    setPending(true);
    setError(null);
    setFieldError(undefined);
    try {
      await apiFetch('/auth/password/reset', { method: 'POST', body: { token, password } });
      queryClient.clear();
      setDone(true);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const detail = caught.body.details?.find((d) => d.path === 'password');
        setFieldError(detail?.message);
        setError(detail ? null : caught.body.message);
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setPending(false);
    }
  }

  if (token === undefined) {
    return <LoadingState />;
  }
  if (!token) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Link incomplete</h1>
        <p className="text-sm text-fg-2">
          Open the link from your email again, or request a new one.
        </p>
        <Button asChild variant="secondary">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }
  if (done) {
    return (
      <div className="space-y-4">
        <CheckCircle2 className="size-6 text-ok" aria-hidden />
        <h1 className="font-display text-2xl font-semibold tracking-tight">Password changed</h1>
        <p className="text-sm text-fg-2">
          You’ve been signed out everywhere. Log in with your new password.
        </p>
        <Button asChild variant="primary">
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-2 text-sm text-fg-2">This signs you out of every device.</p>
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <Field
          label="New password"
          htmlFor="password"
          hint="At least 12 characters."
          error={fieldError}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            autoFocus
            aria-invalid={Boolean(fieldError)}
          />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Change password
        </Button>
      </form>
    </div>
  );
}
