'use client';

import { rememberBetaCode, splitSignupCode } from '@/components/auth/beta-code-field';

import type { AuthResponse } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SocialSignIn } from '@/components/auth/social-sign-in';
import {
  PolicyAcceptanceField,
  policyVersionsFrom,
  useCurrentPolicies,
} from '@/components/auth/policy-acceptance';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { AccessCodeField, forgetInviteCode } from '@/components/auth/access-code-field';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';
import { formText } from '@/lib/form';
import { setSessionHint } from '@/lib/session-hint';
import { errorMessage } from '@/lib/api-errors';

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const policies = useCurrentPolicies();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setFieldErrors({});
    const versions = policyVersionsFrom(policies.data);
    if (!versions || form.get('acceptPolicies') !== 'yes') {
      setError('Accept the Terms and Data Use Policy to create an account.');
      setPending(false);
      return;
    }
    // One field takes both: a beta code is kept for Billing, anything else is the invite code.
    const code = splitSignupCode(formText(form, 'accessCode'));
    rememberBetaCode(code.betaCode);
    try {
      const auth = await apiFetch<AuthResponse>('/auth/signup', {
        method: 'POST',
        body: {
          displayName: formText(form, 'displayName'),
          email: formText(form, 'email'),
          password: formText(form, 'password'),
          ...(code.accessCode ? { accessCode: code.accessCode } : {}),
          ...versions,
        },
      });
      forgetInviteCode();
      queryClient.setQueryData(keys.me, auth);
      setSessionHint(true);
      router.replace(safeNext(params.get('next'), '/app/welcome'));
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
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-2 text-sm text-fg-2">
        Free during early access. Your studio, games and team in one place.
      </p>
      <SocialSignIn next={safeNext(params.get('next'), '/app/welcome')} />
      <form onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-4">
        <FormError message={error} />
        <Field label="Your name" htmlFor="displayName" error={fieldErrors.displayName}>
          <Input
            id="displayName"
            name="displayName"
            autoComplete="name"
            required
            maxLength={80}
            aria-invalid={Boolean(fieldErrors.displayName)}
          />
        </Field>
        <Field label="Email" htmlFor="email" error={fieldErrors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={Boolean(fieldErrors.email)}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint="At least 12 characters. A short phrase works well."
          error={fieldErrors.password}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? 'password-error' : undefined}
          />
        </Field>
        <AccessCodeField error={fieldErrors.accessCode} />
        <PolicyAcceptanceField
          error={fieldErrors.termsVersion ?? fieldErrors.dataUseVersion}
          disabled={pending}
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={pending || policies.isPending || !policies.data}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-fg-3">
        Already have an account?{' '}
        <Link href="/login" className="text-fg underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
