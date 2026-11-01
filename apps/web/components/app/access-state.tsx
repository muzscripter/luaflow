'use client';

import type { ResendVerificationResponse } from '@luaflow/contracts';
import { useMutation } from '@tanstack/react-query';
import { Gamepad2, Lock, MailCheck, Plus, ShieldCheck, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrgOptional } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/queries';

export type AccessReason = 'email_unconfirmed' | 'mfa_required' | 'no_game' | 'role';

/**
 * Why a view is closed to this person, with exactly one next step. Neutral on purpose: none of
 * these is an error, and only `role` is about the member's role.
 */
export function AccessState({
  reason,
  action = 'view this',
}: {
  reason: AccessReason;
  /** For `role`: what the role does not allow, e.g. "view logs". */
  action?: string;
}) {
  const org = useOrgOptional();
  const href = (path: string) => org?.href(path) ?? '/app';
  const copy: Record<AccessReason, { icon: LucideIcon; title: string; body: string }> = {
    email_unconfirmed: {
      icon: MailCheck,
      title: 'Verify your email',
      body: 'Open the link we sent you to confirm this address.',
    },
    mfa_required: {
      icon: ShieldCheck,
      title: 'Turn on two-factor authentication',
      body: 'Studio owners and admins need it before shipLua shows studio data. It takes about a minute.',
    },
    no_game: {
      icon: Gamepad2,
      title: 'Add a game first',
      body: 'This view fills in once a Roblox experience is connected to the studio.',
    },
    role: {
      icon: Lock,
      title: 'You don’t have access',
      body: `Your role doesn’t allow you to ${action}.`,
    },
  };
  const { icon: Icon, title, body } = copy[reason];
  const next: ReactNode =
    reason === 'email_unconfirmed' ? (
      <ResendButton />
    ) : reason === 'mfa_required' ? (
      <LinkButton href={href('/settings?tab=security#two-step')} primary>
        Set up in Settings
      </LinkButton>
    ) : reason === 'no_game' ? (
      <LinkButton href={href('/experiences')} primary>
        Add a game
      </LinkButton>
    ) : (
      <LinkButton href={href('/team')}>Ask an owner or admin</LinkButton>
    );
  return (
    <div role="status" className="flex gap-3 rounded-lg bg-surface p-5 hairline">
      <Icon className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-fg">{title}</h2>
        <p className="mt-1 text-sm text-fg-2">{body}</p>
        <div className="mt-3">{next}</div>
      </div>
    </div>
  );
}

function LinkButton({
  href,
  primary = false,
  children,
}: {
  href: string;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <Button asChild size="sm" variant={primary ? 'primary' : 'secondary'}>
      <Link href={href}>{children}</Link>
    </Button>
  );
}

/** Sends a fresh confirmation link to the signed-in address. */
export function ResendButton({ className }: { className?: string }) {
  const me = useMe();
  const toast = useToast();
  const resend = useMutation({
    mutationFn: () =>
      apiFetch<ResendVerificationResponse>('/auth/email/resend', {
        method: 'POST',
        csrfToken: me.data?.csrfToken,
      }),
    onSuccess: (result) => {
      if (result.status === 'already_verified') {
        void me.refetch();
        return;
      }
      toast.success(
        result.status === 'sent' ? 'Link sent' : 'A link was sent a moment ago',
        'Check your inbox, and spam if it isn’t there in a minute.',
      );
    },
    onError: (caught) => toast.error('Couldn’t send the link', errorMessage(caught)),
  });
  return (
    <Button
      type="button"
      size="sm"
      className={className}
      disabled={resend.isPending}
      onClick={() => resend.mutate()}
    >
      {resend.isPending ? 'Sending…' : 'Resend link'}
    </Button>
  );
}

/** A create button the person can see but not use yet; the tooltip says why. */
export function LockedAction({ label, why }: { label: string; why: string }) {
  return (
    <span title={why} tabIndex={0} className="inline-flex rounded-md">
      <Button variant="primary" disabled aria-label={`${label}: ${why}`}>
        <Plus aria-hidden />
        {label}
      </Button>
    </span>
  );
}
