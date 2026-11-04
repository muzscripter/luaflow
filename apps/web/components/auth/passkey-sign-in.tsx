'use client';

import type { AuthResponse, PasskeyOptionsResponse } from '@luaflow/contracts';
import { ChevronRight, KeyRound, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';

/** The person closed the browser's passkey sheet; nothing went wrong, so say nothing. */
export const passkeyCancelled = (error: unknown) =>
  error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'AbortError');

/**
 * "Sign in with a passkey". The browser lists the passkeys it has for this site, so no email is
 * typed. Hidden on browsers without WebAuthn. The WebAuthn helper loads only on click.
 */
export function PasskeySignIn({
  onDone,
  onError,
}: {
  onDone: (auth: AuthResponse) => void;
  onError: (message: string | null) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setSupported(typeof window.PublicKeyCredential === 'function');
  }, []);

  if (!supported) return null;

  async function signIn() {
    setPending(true);
    onError(null);
    try {
      const { startAuthentication } = await import('@simplewebauthn/browser');
      const { challengeId, options } = await apiFetch<PasskeyOptionsResponse>(
        '/auth/passkeys/login/options',
        { method: 'POST', body: {} },
      );
      const credential = await startAuthentication({
        optionsJSON: options as unknown as Parameters<typeof startAuthentication>[0]['optionsJSON'],
      });
      onDone(
        await apiFetch<AuthResponse>('/auth/passkeys/login', {
          method: 'POST',
          body: { challengeId, credential },
        }),
      );
    } catch (caught) {
      if (!passkeyCancelled(caught)) {
        onError(
          caught instanceof ApiError
            ? caught.body.message
            : 'That passkey did not work. Try again or use your password.',
        );
      }
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="mt-3 w-full"
        disabled={pending}
        onClick={() => void signIn()}
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
        Sign in with a passkey
      </Button>
      <details className="group mt-2 text-sm text-fg-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 hover:text-fg [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden
            className="size-3.5 shrink-0 transition-transform duration-200 group-open:rotate-90"
          />
          Lost your passkey?
        </summary>
        <p className="mt-2 leading-6">
          Sign in with your email and password above, or{' '}
          <Link href="/forgot-password" className="text-fg underline-offset-4 hover:underline">
            reset your password by email
          </Link>
          . Then remove the lost passkey in Settings › Security.
        </p>
      </details>
    </>
  );
}
