'use client';

import type { CurrentPoliciesDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export function useCurrentPolicies() {
  return useQuery({
    queryKey: ['auth', 'policies', 'current'],
    queryFn: () => apiFetch<CurrentPoliciesDto>('/auth/policies/current'),
    staleTime: 60_000,
  });
}

/** Versions to send with sign-up / accept once current policies have loaded. */
export function policyVersionsFrom(data: CurrentPoliciesDto | undefined): {
  termsVersion: string;
  dataUseVersion: string;
  /** Sent only after the checkbox (13+ and the policies) is ticked; callers check it first. */
  ageConfirmed: true;
} | null {
  if (!data) return null;
  const termsVersion = data.documents.find((d) => d.kind === 'TERMS')?.version;
  const dataUseVersion = data.documents.find((d) => d.kind === 'DATA_USE')?.version;
  if (!termsVersion || !dataUseVersion) return null;
  return { termsVersion, dataUseVersion, ageConfirmed: true };
}

/**
 * Required checkbox affirming age (13+) and current Terms + Data Use Policy. Versions come from the API so a
 * stale tab cannot accept an outdated hash silently.
 */
export function PolicyAcceptanceField({ error, disabled }: { error?: string; disabled?: boolean }) {
  const policies = useCurrentPolicies();
  const banner = policies.data?.banner;
  return (
    <div className="space-y-2">
      {banner ? (
        <p className="rounded-md bg-bg-subtle px-3 py-2 text-xs text-fg-2 hairline">{banner}</p>
      ) : null}
      <label className="flex cursor-pointer gap-3 text-sm text-fg-2">
        <input
          type="checkbox"
          name="acceptPolicies"
          value="yes"
          required
          disabled={disabled || policies.isPending || !policies.data}
          className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
          aria-invalid={Boolean(error)}
        />
        <span>
          I am 13 or older (with a parent or guardian’s permission if I am under 18). I agree to the{' '}
          <Link
            href="/terms"
            target="_blank"
            className="underline underline-offset-4 hover:text-fg"
          >
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link
            href="/data-use"
            target="_blank"
            className="underline underline-offset-4 hover:text-fg"
          >
            Data Use Policy
          </Link>{' '}
          and have read the{' '}
          <Link
            href="/privacy"
            target="_blank"
            className="underline underline-offset-4 hover:text-fg"
          >
            Privacy Policy
          </Link>
          . AI-improvement data sharing stays off unless I turn it on later in Settings.
        </span>
      </label>
      {error ? (
        <p id="acceptPolicies-error" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
