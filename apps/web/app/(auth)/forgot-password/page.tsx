'use client';

import { Loader2, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';

export default function ForgotPasswordPage() {
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = formText(new FormData(event.currentTarget), 'email');
    setPending(true);
    setError(null);
    try {
      await apiFetch('/auth/password/forgot', { method: 'POST', body: { email } });
      setSentTo(email);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong.');
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <MailCheck className="size-6 text-signal" aria-hidden />
        <h1 className="font-display text-2xl font-semibold tracking-tight">Check your email</h1>
        <p className="text-sm text-fg-2">
          If an account exists for <span className="text-fg">{sentTo}</span>, a reset link is on its
          way. It expires in one hour.
        </p>
        <Link href="/login" className="text-sm text-fg underline underline-offset-4">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-2 text-sm text-fg-2">We’ll email you a link to choose a new one.</p>
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Send reset link
        </Button>
      </form>
      <p className="mt-6 text-sm text-fg-3">
        Remembered it?{' '}
        <Link href="/login" className="text-fg underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
