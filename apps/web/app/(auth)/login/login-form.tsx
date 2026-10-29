'use client';

import {
  MFA_CHALLENGE_TTL_MS,
  MFA_SIGN_IN_EXPIRED,
  type AuthResponse,
  type LoginResponse,
} from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { oauthErrorMessage, SocialSignIn } from '@/components/auth/social-sign-in';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys, useMe } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';
import { formText } from '@/lib/form';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(() => oauthErrorMessage(params.get('error')));
  const [challenge, setChallenge] = useState<PendingChallenge | null>(null);
  const me = useMe();
  const [switching, setSwitching] = useState(false);

  // Signing in with Roblox on an account with two-step sign-in comes back here with
  // the challenge in the fragment, which no server or log sees. Read it once, then drop it.
  useEffect(() => {
    const match = /^#mfa=([\w-]{20,200})$/.exec(window.location.hash);
    if (!match?.[1]) return;
    // The API made this challenge just before redirecting; it holds it for the same 10 minutes.
    setChallenge({ token: match[1], expiresAt: Date.now() + MFA_CHALLENGE_TTL_MS });
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }, []);

  function finish(auth: AuthResponse) {
    queryClient.setQueryData(keys.me, auth);
    router.replace(safeNext(params.get('next')));
  }

  function fail(caught: unknown) {
    setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong. Try again.');
    setPending(false);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const result = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: { email: formText(form, 'email'), password: formText(form, 'password') },
      });
      if ('mfaRequired' in result) {
        // Timed from this browser's clock, not the API's `expiresAt`, so a skewed clock cannot
        // end the step early. The API enforces the real limit either way.
        setChallenge({
          token: result.challengeToken,
          expiresAt: Date.now() + MFA_CHALLENGE_TTL_MS,
        });
        setPending(false);
        return;
      }
      finish(result);
    } catch (caught) {
      fail(caught);
    }
  }

  const restart = useCallback((message?: string) => {
    setChallenge(null);
    setError(message ?? null);
  }, []);

  if (challenge) {
    return (
      <SecondFactorStep
        challengeToken={challenge.token}
        expiresAt={challenge.expiresAt}
        onDone={finish}
        onRestart={restart}
      />
    );
  }

  // Already signed in on this browser: offer to carry on instead of asking for a password again.
  if (me.data && !switching) {
    const auth = me.data;
    return (
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-2 text-sm text-fg-2">
          You're signed in as <span className="text-fg">{auth.user.displayName}</span> (
          {auth.user.email}).
        </p>
        <Button asChild variant="primary" size="lg" className="mt-6 w-full">
          <Link href={safeNext(params.get('next'))}>Continue</Link>
        </Button>
        <Button
          variant="secondary"
          size="lg"
          className="mt-2 w-full"
          disabled={pending}
          onClick={() => {
            setPending(true);
            void apiFetch('/auth/logout', { method: 'POST', csrfToken: auth.csrfToken })
              .catch(() => undefined)
              .finally(() => {
                queryClient.setQueryData(keys.me, null);
                setSwitching(true);
                setPending(false);
              });
          }}
        >
          Use a different account
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Log in to shipLua</h1>
      <p className="mt-2 text-sm text-fg-2">Welcome back.</p>
      <SocialSignIn next={safeNext(params.get('next'))} />
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="mt-6 space-y-4"
        noValidate={false}
      >
        <FormError message={error} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint={
            <Link href="/forgot-password" className="hover:text-fg">
              Forgot your password?
            </Link>
          }
        >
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
        New to shipLua?{' '}
        <Link
          href={`/signup${params.get('next') ? `?next=${encodeURIComponent(params.get('next') ?? '')}` : ''}`}
          className="text-fg underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}

interface PendingChallenge {
  token: string;
  /** Epoch ms after which the API refuses the code. */
  expiresAt: number;
}

function SecondFactorStep({
  challengeToken,
  expiresAt,
  onDone,
  onRestart,
}: {
  challengeToken: string;
  expiresAt: number;
  onDone: (auth: AuthResponse) => void;
  onRestart: (message?: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);

  // When the 10 minutes run out, go back to the form and say so, instead of letting someone
  // type a code the API will refuse anyway. The API enforces the same limit.
  useEffect(() => {
    const timer = window.setTimeout(
      () => onRestart(MFA_SIGN_IN_EXPIRED),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt, onRestart]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      onDone(
        await apiFetch<AuthResponse>('/auth/mfa/login', {
          method: 'POST',
          body: { challengeToken, code: formText(form, 'code').replace(/\s/g, '') },
        }),
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        onRestart(caught.body.message);
        return;
      }
      setError(
        caught instanceof ApiError ? caught.body.message : 'Something went wrong. Try again.',
      );
      setPending(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Two-step sign-in</h1>
      <p className="mt-2 text-sm text-fg-2">
        {useRecovery
          ? 'Enter one of the recovery codes you saved. Each code works once.'
          : 'Enter the 6-digit code from your authenticator app.'}
      </p>
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        <FormError message={error} />
        <Field label={useRecovery ? 'Recovery code' : 'Code'} htmlFor="code">
          {useRecovery ? (
            <Input
              key="recovery"
              id="code"
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              spellCheck={false}
              placeholder="xxxxx-xxxxx"
              maxLength={16}
              className="font-mono tracking-widest"
            />
          ) : (
            <CodeInput
              key="totp"
              id="code"
              name="code"
              groups={[3, 3]}
              placeholder="000000"
              required
              autoFocus
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? 'Checking…' : 'Continue'}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-sm text-fg-3">
        <button
          type="button"
          className="hover:text-fg"
          onClick={() => {
            setUseRecovery((value) => !value);
            setError(null);
          }}
        >
          {useRecovery ? 'Use your authenticator app' : 'Use a recovery code'}
        </button>
        <button type="button" className="hover:text-fg" onClick={() => onRestart()}>
          Start over
        </button>
      </div>
    </div>
  );
}
