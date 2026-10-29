'use client';

import type { InviteLinkPreviewDto, OrgWithRole } from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { useFragmentToken } from '@/lib/fragment-token';
import { keys, useMe } from '@/lib/queries';
import { roleLabel } from '@/lib/roles';

const PENDING_KEY = 'lf:pending-join';

/**
 * Invite links carry the token in the URL fragment (#token=…), which browsers never send to
 * servers. The token waits in this tab's session storage while the person signs in.
 */
export function JoinStudio() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe({ publicPage: true });
  const fragmentToken = useFragmentToken();
  const token = usePendingToken(fragmentToken);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ['invite-link-preview', token],
    queryFn: () =>
      apiFetch<InviteLinkPreviewDto>('/invite-links/preview', {
        method: 'POST',
        body: { token },
      }),
    enabled: typeof token === 'string',
    retry: false,
  });

  if (me.isPending || token === undefined || (token && preview.isPending)) {
    return <LoadingState />;
  }

  if (!token || preview.isError) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          This invite link doesn’t work
        </h1>
        <p className="mt-2 text-sm text-fg-2">
          It may have expired, been used up or been revoked. Ask the person who sent it for a new
          one.
        </p>
      </div>
    );
  }

  const studio = preview.data;
  if (!studio) return <LoadingState />;
  const intro = (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Join {studio.orgName}</h1>
      {studio.orgDescription ? (
        <p className="mt-2 text-sm text-fg-2">{studio.orgDescription}</p>
      ) : null}
      <p className="mt-3 text-sm text-fg-2">
        You’ll join as <span className="text-fg">{roleLabel(studio.role)}</span>.
      </p>
    </>
  );

  if (!me.data) {
    const next = encodeURIComponent('/join');
    return (
      <div>
        {intro}
        <div className="mt-6 flex gap-3">
          <Button asChild variant="primary">
            <Link href={`/signup?next=${next}`}>Create account</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/login?next=${next}`}>Log in</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!me.data.user.emailVerified) {
    return (
      <div>
        {intro}
        <VerifyFirst email={me.data.user.email} csrfToken={me.data.csrfToken} />
      </div>
    );
  }

  async function join() {
    setPending(true);
    setError(null);
    try {
      const joined = await apiFetch<OrgWithRole>('/invite-links/accept', {
        method: 'POST',
        body: { token },
        csrfToken: me.data?.csrfToken,
      });
      forgetPendingToken();
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      router.replace(`/app/${joined.org.slug}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong.');
      setPending(false);
    }
  }

  return (
    <div>
      {intro}
      <p className="mt-1 text-sm text-fg-3">Signed in as {me.data.user.email}.</p>
      <div className="mt-6 space-y-4">
        <FormError message={error} />
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          onClick={() => void join()}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Join {studio.orgName}
        </Button>
      </div>
    </div>
  );
}

/** Links can be forwarded anywhere, so joining needs an address the person has proven. */
function VerifyFirst({ email, csrfToken }: { email: string; csrfToken: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  async function resend() {
    setState('sending');
    try {
      await apiFetch('/auth/email/resend', { method: 'POST', csrfToken });
      setState('sent');
    } catch {
      setState('failed');
    }
  }
  return (
    <div className="mt-6 space-y-4 rounded-md bg-bg-subtle p-4 hairline">
      <p className="text-sm text-fg">Verify your email to join</p>
      <p className="text-sm text-fg-2">
        Open the verification link we email to {email}, then come back to this invite link and join.
        No email? Send it again.
      </p>
      <FormError message={state === 'failed' ? 'The email could not be sent. Try again.' : null} />
      {state === 'sent' ? (
        <p role="status" className="text-xs text-ok">
          Sent. Check your inbox and spam folder.
        </p>
      ) : (
        <Button variant="secondary" onClick={() => void resend()} disabled={state === 'sending'}>
          {state === 'sending' ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Send the link again
        </Button>
      )}
    </div>
  );
}

function usePendingToken(fromFragment: string | null | undefined): string | null | undefined {
  if (fromFragment === undefined) return undefined;
  try {
    if (fromFragment) {
      window.sessionStorage.setItem(PENDING_KEY, fromFragment);
      return fromFragment;
    }
    return window.sessionStorage.getItem(PENDING_KEY);
  } catch {
    return fromFragment;
  }
}

function forgetPendingToken() {
  try {
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // storage unavailable; nothing to clear
  }
}
