'use client';

import type { OrgWithRole } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { keys, useMe } from '@/lib/queries';

/**
 * Invitation links carry the token in the URL fragment (#token=…), which browsers never send
 * to servers or in Referer headers.
 */
export function AcceptInvitation() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const [token, setToken] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token');
    setToken(value);
  }, []);

  if (me.isPending) {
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

  const next = `/invite#token=${encodeURIComponent(token)}`;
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
