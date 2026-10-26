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

export default function VerifyEmailPage() {
  const token = useFragmentToken();
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);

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
      .catch((caught: unknown) => {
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
          You can send a new link from the banner at the top of your dashboard.
        </p>
        <Button asChild variant="secondary">
          <Link href="/app">Go to ShipLua</Link>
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
        <Link href="/app">Continue to ShipLua</Link>
      </Button>
    </div>
  );
}
