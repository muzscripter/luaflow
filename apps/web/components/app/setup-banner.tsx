'use client';

import type { ResendVerificationResponse } from '@luaflow/contracts';
import { useMutation } from '@tanstack/react-query';
import { Info, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useSetupGate } from '@/components/app/setup-gate';
import { Button } from '@/components/ui/button';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/queries';

/*
 * One neutral setup line for what the account still needs: a confirmed email and, for owners and
 * admins, two-step sign-in. Replaces the separate email and two-step banners. Resend says plainly
 * what happened (sent, sent a moment ago with a countdown, or email is off on this server).
 */
const dismissKey = (userId: string) => `shiplua:verify-dismissed:${userId}`;

export function SetupBanner() {
  const me = useMe();
  const { href, role } = useOrg();
  const gate = useSetupGate();
  const pathname = usePathname();
  const toast = useToast();
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [emailDismissed, setEmailDismissed] = useState(true);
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
      setEmailDismissed(window.localStorage.getItem(dismissKey(userId)) === '1');
    } catch {
      setEmailDismissed(false);
    }
  }, [userId]);

  if (!user) return null;
  const privileged = role === 'OWNER' || role === 'ADMIN';
  const needsMfa =
    Boolean(me.data?.privilegedMfaRequired ?? privileged) && me.data?.mfaEnabled === false;
  const needsEmail = !user.emailVerified && !emailDismissed;
  if (!needsMfa && !needsEmail) return null;

  const deliveryOff = me.data?.emailDelivery === false;
  const secondsLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const onSettings = pathname.includes('/settings');
  const hideEmail = () => {
    setEmailDismissed(true);
    try {
      window.localStorage.setItem(dismissKey(user.id), '1');
    } catch {
      // Hidden for this visit only.
    }
  };
  const mfaText = gate.blocked
    ? 'Turn on two-step sign-in to open this studio’s data.'
    : 'Owners and admins need two-step sign-in.';
  const emailText = deliveryOff
    ? 'Your email isn’t confirmed, and shipLua can’t send email right now.'
    : 'Confirm your email with the link we sent.';

  return (
    <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-3 py-1.5 text-xs sm:gap-3 sm:px-6 lg:px-8">
      <Info className="size-3.5 shrink-0 text-fg-3" aria-hidden />
      <p className="min-w-0 flex-1 text-fg-2">
        <span className="sm:hidden">
          {needsMfa ? (
            `Turn on two-step sign-in${needsEmail ? ' and confirm your email' : ''}`
          ) : (
            <>
              Confirm your email
              <span className="block truncate text-fg">{user.email}</span>
            </>
          )}
        </span>
        <span className="hidden sm:inline">
          {needsEmail ? `${emailText} ` : ''}
          {needsMfa ? mfaText : ''}
        </span>
      </p>
      {needsEmail && !deliveryOff ? (
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending || secondsLeft > 0}
          className="relative shrink-0 text-fg underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-3.5 before:content-[''] hover:text-fg-2 disabled:no-underline disabled:opacity-60"
        >
          {resend.isPending ? 'Sending…' : secondsLeft > 0 ? `${secondsLeft}s` : 'Resend'}
        </button>
      ) : null}
      {needsMfa && !onSettings ? (
        <Link
          href={href('/settings?tab=security#two-step')}
          className="relative shrink-0 text-fg underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-3.5 before:content-[''] hover:text-fg-2"
        >
          Set up
        </Link>
      ) : null}
      {needsEmail && !needsMfa ? (
        <Button
          variant="ghost"
          size="icon"
          onClick={hideEmail}
          className="size-6 text-fg-3"
          aria-label="Dismiss email reminder"
        >
          <X className="size-3.5" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
