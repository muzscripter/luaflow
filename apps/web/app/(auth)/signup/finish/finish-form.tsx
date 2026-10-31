'use client';

import { rememberBetaCode, splitSignupCode } from '@/components/auth/beta-code-field';

import type { AuthResponse, PendingSignup } from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import {
  PolicyAcceptanceField,
  policyVersionsFrom,
  useCurrentPolicies,
} from '@/components/auth/policy-acceptance';
import { PROVIDER_NAME } from '@/components/auth/social-sign-in';
import { Button } from '@/components/ui/button';
import { AccessCodeField, forgetInviteCode } from '@/components/auth/access-code-field';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';
import { formText } from '@/lib/form';
import { errorMessage } from '@/lib/api-errors';

/** New social users provide their account details and invite code here. */
export function FinishSignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const policies = useCurrentPolicies();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const signup = useQuery({
    queryKey: ['auth', 'oauth', 'pending'],
    queryFn: () => apiFetch<PendingSignup>('/auth/oauth/pending'),
    retry: false,
    staleTime: Infinity,
  });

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
      const auth = await apiFetch<AuthResponse>('/auth/oauth/finish', {
        method: 'POST',
        body: {
          displayName: formText(form, 'displayName'),
          email: formText(form, 'email'),
          ...(code.accessCode ? { accessCode: code.accessCode } : {}),
          ...versions,
        },
      });
      forgetInviteCode();
      queryClient.setQueryData(keys.me, auth);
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

  if (signup.isPending) {
    return <Loader2 className="mx-auto size-5 animate-spin text-fg-3" aria-label="Loading" />;
  }

  if (!signup.data) {
    return (
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Start again</h1>
        <p className="mt-2 text-sm text-fg-2">
          This sign-up expired or was already used. Social sign-ups have 15 minutes to finish.
        </p>
        <Button asChild variant="primary" size="lg" className="mt-8 w-full">
          <Link href="/signup">Back to sign up</Link>
        </Button>
      </div>
    );
  }

  const provider = PROVIDER_NAME[signup.data.provider];
  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">One more step</h1>
      <p className="mt-2 text-sm text-fg-2">
        {provider} confirmed who you are. Add an email for invites, release notes and account
        recovery. We&rsquo;ll send a link to verify it.
      </p>
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <Field label="Your name" htmlFor="displayName" error={fieldErrors.displayName}>
          <Input
            id="displayName"
            name="displayName"
            autoComplete="name"
            required
            maxLength={80}
            defaultValue={signup.data.suggestedName ?? ''}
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
            autoFocus
            aria-invalid={Boolean(fieldErrors.email)}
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
    </div>
  );
}
