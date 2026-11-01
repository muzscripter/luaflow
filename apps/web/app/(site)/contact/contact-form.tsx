'use client';

import { ContactRequestSchema } from '@luaflow/contracts';
import { ArrowRight, Check } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { errorMessage } from '@/lib/api-errors';

type Errors = Partial<Record<'name' | 'email' | 'subject' | 'message', string>>;

export function ContactForm() {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = ContactRequestSchema.safeParse({
      name: formText(form, 'name'),
      email: formText(form, 'email'),
      subject: formText(form, 'subject'),
      message: formText(form, 'message'),
      website: formText(form, 'website'),
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Errors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      await apiFetch('/public/contact', { method: 'POST', body: parsed.data });
      setSentTo(parsed.data.email);
    } catch (error) {
      setFormError(
        error instanceof ApiError && error.status === 429
          ? 'Too many messages from this network. Try again in an hour.'
          : errorMessage(error),
      );
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <div role="status" className="self-start rounded-xl bg-surface p-6 hairline sm:p-8">
        <span className="flex size-8 items-center justify-center rounded-full bg-fg text-bg">
          <Check className="size-4" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold tracking-[-0.02em]">Message sent.</h2>
        <p className="mt-1.5 text-sm text-fg-2">
          Thanks. We will reply to <span className="text-fg">{sentTo}</span>.
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      className="flex flex-col gap-5 self-start rounded-xl bg-surface p-6 hairline sm:p-8"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Your name"
            maxLength={100}
            aria-invalid={Boolean(errors.name)}
            className="h-10"
          />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@studio.com"
            maxLength={254}
            aria-invalid={Boolean(errors.email)}
            className="h-10"
          />
        </Field>
      </div>
      <Field label="Subject" htmlFor="subject" error={errors.subject}>
        <Input
          id="subject"
          name="subject"
          placeholder="What is it about?"
          maxLength={150}
          aria-invalid={Boolean(errors.subject)}
          className="h-10"
        />
      </Field>
      <Field label="Message" htmlFor="message" error={errors.message}>
        <Textarea
          id="message"
          name="message"
          rows={6}
          maxLength={5000}
          placeholder="Your studio, your game and what you need."
          aria-invalid={Boolean(errors.message)}
          className="min-h-36 font-sans text-sm leading-6"
        />
      </Field>
      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <FormError message={formError} />
      <div className="flex flex-col-reverse items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-fg-2">
          We only use your email to reply. See the{' '}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-fg">
            privacy policy
          </Link>
          .
        </p>
        <Button type="submit" variant="primary" size="lg" className="min-h-11" disabled={pending}>
          {pending ? 'Sending…' : 'Send message'}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </form>
  );
}
