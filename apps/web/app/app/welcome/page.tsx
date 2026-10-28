'use client';

import { JOB_ROLES, START_WITH, type AuthResponse } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { JOB_ROLE_LABEL, START_WITH_LABEL, splitName } from '@/lib/onboarding';
import { keys, useMe, useOrgs } from '@/lib/queries';

/** Step 1 of 2: "Let's get to know you". Nothing here is required to use ShipLua later. */
export default function WelcomePage() {
  const me = useMe();
  const orgs = useOrgs();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const user = me.data?.user;
  if (!user) return null;
  const name = splitName(user.displayName);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const displayName = [formText(form, 'firstName'), formText(form, 'lastName')]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(' ');
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const updated = await apiFetch<{ user: AuthResponse['user'] }>('/auth/profile', {
        method: 'PATCH',
        body: {
          displayName,
          jobRole: formText(form, 'jobRole'),
          startWith: formText(form, 'startWith'),
          productNews: form.get('productNews') === 'on',
          onboarded: true,
        },
        csrfToken: me.data?.csrfToken,
      });
      queryClient.setQueryData<AuthResponse | null>(keys.me, (current) =>
        current ? { ...current, user: updated.user } : current,
      );
      router.replace((orgs.data?.length ?? 0) > 0 ? '/app' : '/app/new');
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((detail) => [detail.path, detail.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length > 0 ? null : caught.body.message);
      } else {
        setError('Something went wrong. Try again.');
      }
      setPending(false);
    }
  }

  return (
    <OnboardingFrame step="Step 1 of 2">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Let’s get to know you</h1>
      <p className="mt-2 text-sm text-fg-2">So ShipLua can start you in the right place.</p>
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          <Field label="First name" htmlFor="firstName" error={fieldErrors.displayName}>
            <Input
              id="firstName"
              name="firstName"
              autoComplete="given-name"
              required
              maxLength={50}
              defaultValue={name.first}
              autoFocus
            />
          </Field>
          <Field label="Last name" htmlFor="lastName">
            <Input
              id="lastName"
              name="lastName"
              autoComplete="family-name"
              maxLength={49}
              defaultValue={name.last}
            />
          </Field>
        </div>
        <Field label="What’s your role?" htmlFor="jobRole" error={fieldErrors.jobRole}>
          <Select id="jobRole" name="jobRole" required defaultValue={user.jobRole ?? ''}>
            <option value="" disabled>
              Select a role
            </option>
            {JOB_ROLES.map((role) => (
              <option key={role} value={role}>
                {JOB_ROLE_LABEL[role]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Where would you like to start?"
          htmlFor="startWith"
          error={fieldErrors.startWith}
        >
          <Select id="startWith" name="startWith" required defaultValue={user.startWith ?? ''}>
            <option value="" disabled>
              Select a starting point
            </option>
            {START_WITH.map((value) => (
              <option key={value} value={value}>
                {START_WITH_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Email address" htmlFor="email">
          <Input id="email" value={user.email} readOnly disabled />
        </Field>
        <label className="flex items-start gap-3 pt-1 text-sm text-fg-2">
          <input
            type="checkbox"
            name="productNews"
            defaultChecked={user.productNews}
            className="mt-0.5 size-4 shrink-0 accent-brand"
          />
          Send me product updates and Roblox analytics tips. Unsubscribe at any time.
        </label>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Continue
        </Button>
        <p className="text-xs leading-5 text-fg-3">
          By continuing you agree to the{' '}
          <Link href="/terms" className="underline underline-offset-4 hover:text-fg-2">
            Terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-fg-2">
            Privacy notice
          </Link>
          .
        </p>
      </form>
    </OnboardingFrame>
  );
}
