'use client';

import type { LoginChallengeConfig } from '@luaflow/contracts';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      callback: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
      theme?: 'auto' | 'light' | 'dark';
    },
  ): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

/** Loads Turnstile once, and only when a sign-in actually needs the check. */
function loadTurnstile(): Promise<TurnstileApi> {
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) {
      resolve(window.turnstile);
      return;
    }
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing'));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile box shown after the API answers `challenge_required`. Calls `onToken`
 * with a fresh token (or null when it expires) for the next login attempt.
 */
export function HumanCheck({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let widgetId: string | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const { siteKey } = await apiFetch<LoginChallengeConfig>('/auth/login/challenge');
        if (!siteKey) throw new Error('no site key');
        const turnstile = await loadTurnstile();
        if (cancelled || !box.current) return;
        widgetId = turnstile.render(box.current, {
          sitekey: siteKey,
          // The API only accepts tokens minted for this action.
          action: 'login',
          theme: 'auto',
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => setFailed(true),
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [onToken]);

  return (
    <div className="space-y-2">
      <p className="text-sm text-fg-2">Confirm you are a person, then log in again.</p>
      <div ref={box} />
      {failed ? (
        <p className="text-sm text-danger" role="alert">
          The check could not load. Refresh the page and try again.
        </p>
      ) : null}
    </div>
  );
}
