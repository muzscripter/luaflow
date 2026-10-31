'use client';

import { useEffect, useState } from 'react';
import { Field, Input } from '@/components/ui/field';

export { splitSignupCode } from '@/lib/signup-code';

const KEY = 'shiplua.pendingBetaCode';
export function pendingBetaCode(): string {
  try {
    return window.sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
export function clearPendingBetaCode() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* Storage may be disabled. */
  }
}

/** Keeps a beta code for Billing to redeem after a workspace exists. */
export function rememberBetaCode(code: string) {
  try {
    if (code.trim()) window.sessionStorage.setItem(KEY, code.trim());
    else clearPendingBetaCode();
  } catch {
    /* Optional convenience. */
  }
}

/** Carried through onboarding in this browser tab; credit claims still use Billing's endpoint. */
export function BetaCodeField() {
  const [code, setCode] = useState('');
  useEffect(() => {
    setCode(pendingBetaCode());
  }, []);
  return (
    <details className="text-sm text-fg-2" open={Boolean(code) || undefined}>
      <summary className="cursor-pointer py-2">Have a beta code?</summary>
      <Field
        label="Beta code (optional)"
        htmlFor="beta-code"
        hint="Promotional credits for a studio, not an invite to sign up. We’ll carry it to Billing after you create or join a workspace; confirm there to redeem and see the credits and expiry."
      >
        <Input
          id="beta-code"
          name="betaCode"
          value={code}
          maxLength={80}
          autoComplete="off"
          onChange={(event) => {
            const value = event.target.value;
            setCode(value);
            try {
              if (value.trim()) window.sessionStorage.setItem(KEY, value.trim());
              else clearPendingBetaCode();
            } catch {
              /* Optional convenience. */
            }
          }}
        />
      </Field>
    </details>
  );
}
