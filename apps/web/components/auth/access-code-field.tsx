'use client';

import type { SignupMode } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Field, Input } from '@/components/ui/field';
import { apiFetch } from '@/lib/api';

const STORED_CODE = 'shiplua.inviteCode';

/** The invite code from the link, kept for the length of a Roblox sign-in round trip. */
export function useInviteCode(): string {
  const params = useSearchParams();
  const fromLink = params.get('invite')?.slice(0, 40) ?? '';
  const [stored, setStored] = useState('');
  useEffect(() => {
    try {
      if (fromLink) window.sessionStorage.setItem(STORED_CODE, fromLink);
      else setStored(window.sessionStorage.getItem(STORED_CODE) ?? '');
    } catch {
      // Storage can be off; the code then only works on this page.
    }
  }, [fromLink]);
  return fromLink || stored;
}

export function forgetInviteCode() {
  try {
    window.sessionStorage.removeItem(STORED_CODE);
  } catch {
    // Nothing stored.
  }
}

/**
 * The optional "Invite code" field. Shown open when sign-up is invite-only or the link carried
 * a code; otherwise it stays behind a small link so it doesn't look required.
 */
export function AccessCodeField({ error }: { error?: string | undefined }) {
  const code = useInviteCode();
  const [open, setOpen] = useState(false);
  const mode = useQuery({
    queryKey: ['auth', 'signup-mode'],
    queryFn: () => apiFetch<SignupMode>('/auth/signup-mode'),
    staleTime: 60_000,
  });
  const inviteOnly = mode.data?.inviteOnly ?? false;
  const shown = open || inviteOnly || Boolean(code) || Boolean(error);

  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-fg-3 underline-offset-4 hover:text-fg hover:underline"
      >
        Have an invite code?
      </button>
    );
  }
  return (
    <Field
      label="Invite code"
      htmlFor="accessCode"
      hint={
        inviteOnly ? (
          <>
            ShipLua is invite-only for now. Use the code from your invite or a friend’s referral,
            or{' '}
            <Link href="/request-access" className="text-fg underline underline-offset-4">
              ask for access
            </Link>
            .
          </>
        ) : (
          'Optional. A friend’s referral code or an invite from the ShipLua team.'
        )
      }
      error={error}
    >
      <Input
        // Remount when the stored code arrives so the field shows it.
        key={code}
        id="accessCode"
        name="accessCode"
        autoComplete="off"
        spellCheck={false}
        defaultValue={code}
        placeholder="INV-XXXX-XXXX or REF-XXXXXX"
        maxLength={40}
        required={inviteOnly}
        aria-invalid={Boolean(error)}
        className="font-mono uppercase placeholder:normal-case"
      />
    </Field>
  );
}
