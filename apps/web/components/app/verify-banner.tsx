'use client';

import { useMutation } from '@tanstack/react-query';
import { MailWarning } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/queries';

export function VerifyEmailBanner() {
  const me = useMe();
  const resend = useMutation({
    mutationFn: () =>
      apiFetch('/auth/email/resend', { method: 'POST', csrfToken: me.data?.csrfToken }),
  });
  const user = me.data?.user;
  if (!user || user.emailVerified) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warn/20 bg-warn/[0.06] px-4 py-2 text-xs sm:px-6 lg:px-8">
      <MailWarning className="size-3.5 shrink-0 text-warn" aria-hidden />
      <span className="text-fg-2">
        Confirm your email address. We sent a link to <span className="text-fg">{user.email}</span>.
      </span>
      {resend.isSuccess ? (
        <span role="status" className="text-ok">
          Sent. Check your inbox.
        </span>
      ) : (
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending}
          className="text-fg underline underline-offset-4 hover:text-signal disabled:opacity-60"
        >
          Send a new link
        </button>
      )}
      {resend.isError ? (
        <span role="alert" className="text-danger">
          {resend.error instanceof ApiError ? resend.error.body.message : 'Could not send.'}
        </span>
      ) : null}
    </div>
  );
}
