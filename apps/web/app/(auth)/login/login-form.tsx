'use client';

import { MFA_CHALLENGE_TTL_MS, type AuthResponse, type LoginResponse } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { HumanCheck } from '@/components/auth/human-check';
import { PasskeySignIn } from '@/components/auth/passkey-sign-in';
import { oauthErrorMessage, SocialSignIn } from '@/components/auth/social-sign-in';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys, useMe } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';
import { formText } from '@/lib/form';
import { setSessionHint } from '@/lib/session-hint';
import { errorMessage } from '@/lib/api-errors';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(() => oauthErrorMessage(params.get('error')));
  const [challenge, setChallenge] = useState<string | null>(null);
  // Set when the API asks this sign-in to pass a human check first.
  const [humanCheck, setHumanCheck] = useState(false);
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanRound, setHumanRound] = useState(0);
  const me = useMe({ publicPage: true });
  const [switching, setSwitching] = useState(false);

  // Signing in with Roblox on an account with two-step sign-in comes back here with
  // the challenge in the fragment, which no server or log sees. Read it once, then drop it.
  useEffect(() => {
    const match = /^#mfa=([\w-]{20,200})$/.exec(window.location.hash);
    if (!match?.[1]) return;
    setChallenge(match[1]);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }, []);

  const onHumanToken = useCallback((token: string | null) => setHumanToken(token), []);

  const restart = useCallback((message?: string) => {
    setChallenge(null);
    setError(message ?? null);
  }, []);

  function finish(auth: AuthResponse) {
    queryClient.setQueryData(keys.me, auth);
    setSessionHint(true);
    router.replace(safeNext(params.get('next')));
  }

  function fail(caught: unknown) {
    if (caught instanceof ApiError && caught.body.code === 'challenge_required') {
      // Each Turnstile token works once: show a fresh box for the next try.
      setHumanCheck(true);
      setHumanToken(null);
      setHumanRound((round) => round + 1);
      setError(humanCheck ? errorMessage(caught) : null);
      setPending(false);
      return;
    }
    setError(errorMessage(caught));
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
        body: {
          email: formText(form, 'email'),
          password: formText(form, 'password'),
          ...(humanToken ? { humanCheckToken: humanToken } : {}),
        },
      });
      if ('mfaRequired' in result) {
        setChallenge(result.challengeToken);
        setPending(false);
        return;
      }
      finish(result);
    } catch (caught) {
      fail(caught);
    }
  }

  if (challenge) {
    return <SecondFactorStep challengeToken={challenge} onDone={finish} onRestart={restart} />;
  }

  // Already signed in on this browser: offer to carry on instead of asking for a password again.
  if (me.data && !switching) {
    const auth = me.data;
    return (
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Welcome back, you're signed in as {auth.user.displayName}
        </h1>
        <p className="mt-2 text-sm text-fg-2">{auth.user.email}</p>
        <Button asChild variant="primary" size="lg" className="mt-6 w-full">
          <Link href={safeNext(params.get('next'))}>Continue</Link>
        </Button>
        <button
          type="button"
          className="mt-4 text-sm text-fg-2 underline-offset-4 hover:text-fg hover:underline disabled:opacity-50"
          disabled={pending}
          onClick={() => {
            setPending(true);
            void apiFetch('/auth/logout', { method: 'POST', csrfToken: auth.csrfToken })
              .catch(() => undefined)
              .finally(() => {
                queryClient.setQueryData(keys.me, null);
                setSessionHint(false);
                setSwitching(true);
                setPending(false);
              });
          }}
        >
          Use a different account
        </button>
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
            <Link
              href="/forgot-password"
              className="text-fg-3 underline underline-offset-4 hover:text-fg"
            >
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
        {humanCheck ? <HumanCheck key={humanRound} onToken={onHumanToken} /> : null}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={pending || (humanCheck && !humanToken)}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <PasskeySignIn onDone={finish} onError={setError} />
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

function SecondFactorStep({
  challengeToken,
  onDone,
  onRestart,
}: {
  challengeToken: string;
  onDone: (auth: AuthResponse) => void;
  onRestart: (message?: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);

  // The server forgets a pending two-step sign-in after a few minutes; start over then too.
  useEffect(() => {
    const timer = window.setTimeout(
      () => onRestart('This sign-in attempt expired. Sign in again.'),
      MFA_CHALLENGE_TTL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [onRestart]);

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
      setError(errorMessage(caught));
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
