'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { useFragmentToken } from '@/lib/fragment-token';
import { keys } from '@/lib/queries';
import type { AuthResponse, ResendVerificationResponse } from '@luaflow/contracts';
import { useMutation } from '@tanstack/react-query';

export default function VerifyEmailPage() {
  const token = useFragmentToken();
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (token === undefined || started.current) {
      return;
    }
    started.current = true;
    if (!token) {
      setState('error');
      setError('This link is incomplete. Open it again from the email.');
      return;
    }
    apiFetch('/auth/email/verify', { method: 'POST', body: { token } })
      .then(async () => {
        setState('done');
        await queryClient.invalidateQueries({ queryKey: keys.me });
      })
      .catch(async (caught: unknown) => {
        // A link opened twice (mail scanners do this) fails the second time; if the address
        // is already confirmed, that's still a success for the person.
        const me = await apiFetch<AuthResponse>('/auth/me').catch(() => null);
        if (me?.user.emailVerified) {
          setState('done');
          await queryClient.invalidateQueries({ queryKey: keys.me });
          return;
        }
        setSignedIn(me !== null);
        setState('error');
        setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong.');
      });
  }, [token, queryClient]);

  if (state === 'working') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-fg-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Confirming your email…
      </p>
    );
  }
  if (state === 'error') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Couldn’t confirm your email
        </h1>
        <FormError message={error} />
        <p className="text-sm text-fg-2">
          Each link works once, for 24 hours. Asking for a new one doesn’t cancel older links.
        </p>
        {signedIn ? (
          <ResendLink />
        ) : (
          <p className="text-sm text-fg-2">
            Sign in, then send a new link from the banner at the top.
          </p>
        )}
        <Button asChild variant="secondary">
          <Link href={signedIn ? '/app' : '/login'}>{signedIn ? 'Go to shipLua' : 'Sign in'}</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <CheckCircle2 className="size-6 text-ok" aria-hidden />
      <h1 className="font-display text-2xl font-semibold tracking-tight">Email confirmed</h1>
      <p className="text-sm text-fg-2">Thanks. Your address is verified.</p>
      <Button asChild variant="primary">
        <Link href="/app">Continue to shipLua</Link>
      </Button>
    </div>
  );
}

function ResendLink() {
  const resend = useMutation({
    mutationFn: async () => {
      const me = await apiFetch<AuthResponse>('/auth/me');
      return apiFetch<ResendVerificationResponse>('/auth/email/resend', {
        method: 'POST',
        csrfToken: me.csrfToken,
      });
    },
  });
  if (resend.isSuccess) {
    return (
      <p role="status" className="text-sm text-ok">
        {resend.data.status === 'recently_sent'
          ? 'A link was sent a moment ago. Check your inbox and spam folder.'
          : resend.data.status === 'already_verified'
            ? 'Your email is already confirmed.'
            : 'New link sent. Check your inbox.'}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <Button variant="primary" disabled={resend.isPending} onClick={() => resend.mutate()}>
        {resend.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Send a new link
      </Button>
      {resend.isError ? (
        <FormError
          message={resend.error instanceof ApiError ? resend.error.body.message : 'Could not send.'}
        />
      ) : null}
    </div>
  );
}
