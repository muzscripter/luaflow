'use client';

import type { AuthResponse } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';
import { formText } from '@/lib/form';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const auth = await apiFetch<AuthResponse>('/auth/login', {
        method: 'POST',
        body: { email: formText(form, 'email'), password: formText(form, 'password') },
      });
      queryClient.setQueryData(keys.me, auth);
      router.replace(safeNext(params.get('next')));
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.body.message : 'Something went wrong. Try again.',
      );
      setPending(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Log in to LuaFlow</h1>
      <p className="mt-2 text-sm text-fg-2">Welcome back.</p>
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="mt-8 space-y-4"
        noValidate={false}
      >
        <FormError message={error} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-fg-3">
        New to LuaFlow?{' '}
        <Link
          href={`/signup${params.get('next') ? `?next=${encodeURIComponent(params.get('next') ?? '')}` : ''}`}
          className="text-fg underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-xs text-fg-3">
        Forgot your password? Self-service reset is coming soon. Contact support from your
        early-access invitation in the meantime.
      </p>
    </div>
  );
}
