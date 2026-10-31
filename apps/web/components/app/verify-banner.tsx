'use client';

import type { ResendVerificationResponse } from '@luaflow/contracts';
import { useMutation } from '@tanstack/react-query';
import { MailWarning, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/queries';

/*
 * Asks an unverified member to confirm their email. Says plainly what happened on resend:
 * sent (and for how long the link works), already sent a moment ago (with a countdown), or
 * that this server can't send email at all, instead of always claiming "Sent".
 */
const dismissKey = (userId: string) => `shiplua:verify-dismissed:${userId}`;

export function VerifyEmailBanner() {
  const me = useMe();
  const toast = useToast();
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(true);
  const resend = useMutation({
    mutationFn: () =>
      apiFetch<ResendVerificationResponse>('/auth/email/resend', {
        method: 'POST',
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: (result) => {
      if (result.status === 'sent') {
        const hours = Math.round((result.validForSeconds ?? 86_400) / 3600);
        toast.success(
          `Link sent to ${me.data?.user.email ?? 'your inbox'}`,
          `It works for ${hours} hours. Check spam if it isn’t there in a minute.`,
        );
        setWaitUntil(Date.now() + 60_000);
      } else if (result.status === 'recently_sent') {
        setWaitUntil(Date.now() + (result.retryAfterSeconds ?? 60) * 1000);
        toast({
          tone: 'info',
          title: 'A link was sent a moment ago',
          description: 'Check your inbox, or ask again when the timer ends.',
        });
      } else {
        void me.refetch();
      }
    },
    onError: (error) => toast.error('Couldn’t send the link', errorMessage(error)),
  });

  useEffect(() => {
    if (waitUntil === null) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= waitUntil) setWaitUntil(null);
    }, 1000);
    return () => clearInterval(timer);
  }, [waitUntil]);

  const user = me.data?.user;
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    try {
      setDismissed(window.localStorage.getItem(dismissKey(userId)) === '1');
    } catch {
      setDismissed(false);
    }
  }, [userId]);

  if (!user || user.emailVerified || dismissed) {
    return null;
  }
  const deliveryOff = me.data?.emailDelivery === false;
  const secondsLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const hide = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissKey(user.id), '1');
    } catch {
      // Hidden for this visit only.
    }
  };

  return (
    <div className="flex items-center gap-2 border-b border-accent/20 bg-accent/[0.06] px-3 py-1.5 text-xs sm:gap-3 sm:px-6 lg:px-8">
      <MailWarning className="size-3.5 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 text-fg-2">
        {deliveryOff ? (
          <>
            <span className="sm:hidden">
              <span className="block truncate text-fg">{user.email}</span>
              isn’t confirmed. Email is off.
            </span>
            <span className="hidden sm:inline">
              <span className="text-fg">{user.email}</span> isn’t confirmed, and shipLua can’t send
              email right now. Nothing is blocked.
            </span>
          </>
        ) : (
          <>
            <span className="sm:hidden">
              Confirm your email
              <span className="block truncate text-fg">{user.email}</span>
            </span>
            <span className="hidden sm:inline">
              Confirm your email. We sent a link to <span className="text-fg">{user.email}</span>.
            </span>
          </>
        )}
      </p>
      {deliveryOff ? null : (
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending || secondsLeft > 0}
          className="relative shrink-0 text-fg underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-3.5 before:content-[''] hover:text-fg-2 disabled:no-underline disabled:opacity-60"
        >
          {resend.isPending ? 'Sending…' : secondsLeft > 0 ? `${secondsLeft}s` : 'Resend'}
        </button>
      )}
      <Button
        variant="ghost"
        size="icon"
        onClick={hide}
        className="size-6 text-fg-3"
        aria-label="Dismiss email reminder"
      >
        <X className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}
