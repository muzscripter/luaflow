'use client';

import type { ConfirmEmailChangeResponse } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { useFragmentToken } from '@/lib/fragment-token';
import { keys } from '@/lib/queries';

/** Opened from the link sent to a new address; moves the account there. */
export default function ConfirmEmailChangePage() {
  const token = useFragmentToken();
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  const [email, setEmail] = useState('');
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
    apiFetch<ConfirmEmailChangeResponse>('/auth/email/change/confirm', {
      method: 'POST',
      body: { token },
    })
      .then(async (result) => {
        setEmail(result.email);
        setState('done');
        await queryClient.invalidateQueries({ queryKey: keys.me });
      })
      .catch((caught: unknown) => {
        setState('error');
        setError(errorMessage(caught));
      });
  }, [token, queryClient]);

  if (state === 'working') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-fg-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Changing your email…
      </p>
    );
  }
  if (state === 'error') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Couldn’t change your email
        </h1>
        <FormError message={error} />
        <p className="text-sm text-fg-2">
          Each link works once, for one hour, and only the newest one works. Ask for a new one in
          Settings.
        </p>
        <Button asChild variant="secondary">
          <Link href="/app">Go to shipLua</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <CheckCircle2 className="size-6 text-ok" aria-hidden />
      <h1 className="font-display text-2xl font-semibold tracking-tight">Email changed</h1>
      <p className="text-sm text-fg-2">
        You now sign in with {email}, and emails from shipLua go there.
      </p>
      <Button asChild variant="primary">
        <Link href="/app">Continue to shipLua</Link>
      </Button>
    </div>
  );
}
