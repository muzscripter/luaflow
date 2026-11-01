'use client';

import type { AuthResponse, PolicyAcceptanceStatusDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import {
  PolicyAcceptanceField,
  policyVersionsFrom,
  useCurrentPolicies,
} from '@/components/auth/policy-acceptance';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { safeNext } from '@/lib/redirect';

/** Shown when Terms or Data Use Policy versions change after the member last accepted. */
export default function AcceptPoliciesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const current = useCurrentPolicies();
  const status = useQuery({
    queryKey: ['auth', 'policies', 'status'],
    queryFn: () => apiFetch<PolicyAcceptanceStatusDto>('/auth/policies/status'),
  });
  const me = useQuery({
    queryKey: keys.me,
    queryFn: () => apiFetch<AuthResponse>('/auth/me'),
  });

  const accept = useMutation({
    mutationFn: async () => {
      const versions = policyVersionsFrom(current.data);
      if (!versions) throw new Error('Policies are still loading.');
      const csrfToken = me.data?.csrfToken;
      if (!csrfToken) throw new Error('Sign in again to continue.');
      return apiFetch<PolicyAcceptanceStatusDto>('/auth/policies/accept', {
        method: 'POST',
        body: versions,
        csrfToken,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
    },
    onError: (caught) => {
      setError(caught instanceof ApiError ? caught.message : 'Something went wrong. Try again.');
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    if (form.get('acceptPolicies') !== 'yes') {
      setError('Accept the Terms and Data Use Policy to continue.');
      return;
    }
    accept.mutate();
  }

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Updated terms</h1>
      <p className="mt-2 text-sm text-fg-2">
        The Terms of Service or Data Use Policy changed. Review and accept the current versions to
        keep using shipLua.
      </p>
      {current.data?.banner ? (
        <p className="mt-4 rounded-md bg-bg-subtle px-3 py-2 text-xs text-fg-2 hairline">
          {current.data.banner}
        </p>
      ) : null}
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-fg-2">
        {(status.data?.current ?? current.data?.documents ?? []).map((doc) => (
          <li key={doc.kind}>
            <Link
              href={doc.kind === 'TERMS' ? '/terms' : '/data-use'}
              className="underline underline-offset-4 hover:text-fg"
              target="_blank"
            >
              {doc.title ?? doc.kind}
            </Link>
            <span className="text-fg-3"> · {doc.version}</span>
          </li>
        ))}
      </ul>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <FormError message={error} />
        <PolicyAcceptanceField disabled={accept.isPending} />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={accept.isPending}
        >
          {accept.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Accept and continue
        </Button>
      </form>
    </div>
  );
}
