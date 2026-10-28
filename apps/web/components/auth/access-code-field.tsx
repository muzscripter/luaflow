'use client';

import type { SignupMode } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Field, Input } from '@/components/ui/field';
import { apiFetch } from '@/lib/api';

const STORED_CODE = 'shiplua.inviteCode';

/** Read an invite from the URL hash (`#invite=…`) or a legacy `?invite=` query, then clear it. */
function takeInviteFromLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    const fromHash = url.hash.match(/(?:^|#|&)invite=([^&]*)/i)?.[1] ?? '';
    const fromQuery = url.searchParams.get('invite') ?? '';
    const raw = (fromHash || fromQuery).slice(0, 40);
    if (!raw) return '';
    const code = decodeURIComponent(raw).slice(0, 40);
    url.searchParams.delete('invite');
    // Drop only the invite from the hash; keep an empty hash out of the address bar.
    url.hash = '';
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    window.sessionStorage.setItem(STORED_CODE, code);
    return code;
  } catch {
    return '';
  }
}

/** The invite code from the link, kept for the length of a Roblox sign-in round trip. */
export function useInviteCode(): string {
  const [code, setCode] = useState('');
  useEffect(() => {
    try {
      const fromLink = takeInviteFromLocation();
      setCode(fromLink || window.sessionStorage.getItem(STORED_CODE) || '');
    } catch {
      // Storage can be off; the code then only works if typed by hand.
    }
  }, []);
  return code;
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
 * a code; otherwise it stays behind a small link so it doesn't look required. The value is sent
 * only in the signup POST body — never left in a query string.
 */
export function AccessCodeField({ error }: { error?: string | undefined }) {
  const code = useInviteCode();
  const [open, setOpen] = useState(false);
  const mode = useQuery({
    queryKey: ['auth', 'signup-mode'],
    queryFn: () => apiFetch<SignupMode>('/auth/signup-mode'),
    staleTime: 60_000,
  });
  const inviteOnly = mode.data?.inviteOnly ?? true;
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
        inviteOnly
          ? 'shipLua is invite-only for now. Use a valid, unused code from your invite.'
          : 'Optional. A friend’s referral code or an invite from the shipLua team.'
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
