'use client';

import type { OrgWithRole } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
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

/**
 * Invitation links carry the token in the URL fragment (#token=…), which browsers never send
 * to servers or in Referer headers.
 */
export function AcceptInvitation() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe({ publicPage: true });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fragmentToken = useFragmentToken();
  const token = usePendingInvite(fragmentToken);

  if (me.isPending || token === undefined) {
    return <LoadingState />;
  }

  if (!token) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Invitation link incomplete
        </h1>
        <p className="mt-2 text-sm text-fg-2">
          Open the link from your invitation email again. If it still fails, ask the person who
          invited you to send a new invitation.
        </p>
      </div>
    );
  }

  // The token waits in this tab's session storage while the user logs in, so it never
  // appears in a URL query string.
  const next = '/invite';
  if (!me.data) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">You’re invited</h1>
        <p className="mt-2 text-sm text-fg-2">
          Log in or create an account with the email address the invitation was sent to.
        </p>
        <div className="mt-6 flex gap-3">
          <Button asChild variant="primary">
            <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create account</Link>
          </Button>
        </div>
      </div>
    );
  }

  async function accept() {
    setPending(true);
    setError(null);
    try {
      const joined = await apiFetch<OrgWithRole>('/invitations/accept', {
        method: 'POST',
        body: { token },
        csrfToken: me.data?.csrfToken,
      });
      forgetPendingInvite();
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      router.replace(`/app/${joined.org.slug}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.body.message : 'Something went wrong.');
      setPending(false);
    }
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Join the workspace</h1>
      <p className="mt-2 text-sm text-fg-2">
        Signed in as <span className="text-fg">{me.data.user.email}</span>.
      </p>
      <div className="mt-6 space-y-4">
        <FormError message={error} />
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          onClick={() => void accept()}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Accept invitation
        </Button>
      </div>
    </div>
  );
}

const PENDING_KEY = 'lf:pending-invite';

function usePendingInvite(fromFragment: string | null | undefined): string | null | undefined {
  if (fromFragment === undefined) {
    return undefined;
  }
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

function forgetPendingInvite() {
  try {
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // storage unavailable; nothing to clear
  }
}
