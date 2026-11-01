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
import { errorMessage } from '@/lib/api-errors';

/** Step 1 of 2: "Let's get to know you". Nothing here is required to use shipLua later. */
export default function WelcomePage() {
  const me = useMe();
  const orgs = useOrgs();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [jobRole, setJobRole] = useState(me.data?.user.jobRole ?? '');
  const [startWith, setStartWith] = useState(me.data?.user.startWith ?? '');
  const user = me.data?.user;
  if (!user) return null;
  const name = splitName(user.displayName);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const firstName = formText(form, 'firstName').trim();
    const lastName = formText(form, 'lastName').trim();
    const displayName = [firstName, lastName].filter(Boolean).join(' ');
    const role = formText(form, 'jobRole');
    const start = formText(form, 'startWith');
    const local: Record<string, string> = {};
    if (!firstName) local.firstName = 'Add your first name.';
    if (!role) local.jobRole = 'Pick the role that fits you best.';
    if (!start) local.startWith = 'Pick where you’d like to start.';
    if (Object.keys(local).length > 0) {
      setFieldErrors(local);
      setError(null);
      return;
    }
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const updated = await apiFetch<{ user: AuthResponse['user'] }>('/auth/profile', {
        method: 'PATCH',
        body: {
          displayName,
          jobRole: role,
          startWith: start,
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
        setError(errorMessage(caught));
      }
      setPending(false);
    }
  }

  return (
    <OnboardingFrame step="Step 1 of 2">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Let’s get to know you</h1>
      <p className="mt-2 text-sm text-fg-2">So shipLua can start you in the right place.</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          <Field
            label="First name"
            htmlFor="firstName"
            required
            error={fieldErrors.firstName ?? fieldErrors.displayName}
          >
            <Input
              id="firstName"
              name="firstName"
              autoComplete="given-name"
              maxLength={50}
              defaultValue={name.first}
              autoFocus
              aria-invalid={fieldErrors.firstName || fieldErrors.displayName ? true : undefined}
              aria-describedby={
                fieldErrors.firstName || fieldErrors.displayName ? 'firstName-error' : undefined
              }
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
        <Field label="What’s your role?" htmlFor="jobRole" required error={fieldErrors.jobRole}>
          <Select
            id="jobRole"
            name="jobRole"
            value={jobRole}
            onChange={(event) => {
              setJobRole(event.target.value);
              setFieldErrors((current) => {
                if (!current.jobRole) return current;
                const { jobRole: _removed, ...rest } = current;
                return rest;
              });
            }}
            aria-invalid={fieldErrors.jobRole ? true : undefined}
            aria-describedby={fieldErrors.jobRole ? 'jobRole-error' : undefined}
          >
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
          required
          error={fieldErrors.startWith}
        >
          <Select
            id="startWith"
            name="startWith"
            value={startWith}
            onChange={(event) => {
              setStartWith(event.target.value);
              setFieldErrors((current) => {
                if (!current.startWith) return current;
                const { startWith: _removed, ...rest } = current;
                return rest;
              });
            }}
            aria-invalid={fieldErrors.startWith ? true : undefined}
            aria-describedby={fieldErrors.startWith ? 'startWith-error' : undefined}
          >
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
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </OnboardingFrame>
  );
}
