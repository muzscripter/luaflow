'use client';

import { Loader2, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';

/**
 * The page people land on when sign-up is invite-only and they have no code. The server's
 * answer is the same whether or not the email already has an account or a request.
 */
export default function RequestAccessPage() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const note = formText(form, 'note').trim();
    setPending(true);
    setError(null);
    try {
      await apiFetch('/auth/access-request', {
        method: 'POST',
        body: {
          email: formText(form, 'email'),
          name: formText(form, 'name'),
          ...(note ? { note } : {}),
        },
      });
      setSent(true);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong.');
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <MailCheck className="size-6 text-fg-2" aria-hidden />
        <h1 className="font-display text-2xl font-semibold tracking-tight">You’re on the list</h1>
        <p className="text-sm text-fg-2">
          Thanks. shipLua is in a small private beta, so we let people in a few at a time. When it’s
          your turn, an invite that only works for your email arrives from us.
        </p>
        <p className="text-sm">
          <Link href="/login" className="underline underline-offset-4">
            Already have an account? Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Ask for access</h1>
        <p className="text-sm text-fg-2">
          shipLua is invite-only while we work with a small group of Roblox studios. Tell us a
          little about your game and we’ll send an invite when a spot opens.
        </p>
      </div>
      <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        <FormError message={error} />
        <Field label="Your name" htmlFor="name">
          <Input id="name" name="name" autoComplete="name" required minLength={1} maxLength={100} />
        </Field>
        <Field label="Email" htmlFor="email" hint="The invite will only work for this address.">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field
          label="What are you working on? (optional)"
          htmlFor="note"
          hint="A link to your game or group helps us know who you are."
        >
          <Textarea id="note" name="note" rows={3} maxLength={500} />
        </Field>
        <Button type="submit" variant="primary" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Request an invite
        </Button>
      </form>
      <p className="text-sm text-fg-3">
        Have a code already?{' '}
        <Link href="/signup" className="text-fg underline underline-offset-4">
          Create your account
        </Link>
      </p>
    </div>
  );
}
