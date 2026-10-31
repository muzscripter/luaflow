'use client';

import type { MfaEnrollment, MfaStatus, RecoveryCodes } from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Download, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { formText } from '@/lib/form';
import { keys, useMe } from '@/lib/queries';
import { errorMessage } from '@/lib/api-errors';

const MFA_KEY = ['mfa'] as const;

function errorText(caught: unknown) {
  if (!(caught instanceof ApiError)) {
    return errorMessage(caught);
  }
  const detail = caught.body.details?.[0]?.message;
  return detail && detail !== caught.body.message ? detail : caught.body.message;
}

/** Settings panel: authenticator-app two-step sign-in and recovery codes. */
export function TwoStepSignIn() {
  const status = useQuery({
    queryKey: MFA_KEY,
    queryFn: () => apiFetch<MfaStatus>('/auth/mfa'),
  });
  const [codes, setCodes] = useState<string[] | null>(null);
  const section = useRef<HTMLElement>(null);
  // Links to #two-step land here after a client-side navigation, when the browser's own jump ran
  // before this panel existed.
  useEffect(() => {
    if (window.location.hash === '#two-step') section.current?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <section ref={section} id="two-step" className="scroll-mt-16">
      <Panel
        title="Two-step sign-in"
        description="Ask for a code from an authenticator app after your password."
      >
        {codes ? (
          <RecoveryCodesView codes={codes} onDone={() => setCodes(null)} />
        ) : (
          <QueryState query={status} loading={<LoadingState />}>
            {(data) =>
              // DB truth first: an enabled factor stays "On" even if the key service later goes
              // missing (management then fails honestly). Only hide setup when unavailable.
              data.enabled ? (
                <>
                  <Enabled status={data} onCodes={setCodes} />
                  {!data.available ? (
                    <p className="mt-3 text-sm text-fg-2">
                      Two-step is on for this account, but the key service is not configured on this
                      server right now (<code className="text-xs">SHIPLUA_KMS_KEYS</code>). Signing
                      in with a code, new recovery codes, and turning it off need that service.
                    </p>
                  ) : null}
                </>
              ) : !data.available ? (
                <p className="text-sm text-fg-2">
                  Not available on this server: the key service that protects authenticator secrets
                  is not configured (<code className="text-xs">SHIPLUA_KMS_KEYS</code>). Two-step
                  sign-in cannot be turned on until that is set.
                </p>
              ) : (
                <Setup pendingSetup={data.pendingSetup} onCodes={setCodes} />
              )
            }
          </QueryState>
        )}
      </Panel>
    </section>
  );
}

function Setup({
  pendingSetup,
  onCodes,
}: {
  pendingSetup: boolean;
  onCodes: (codes: string[]) => void;
}) {
  const { csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    try {
      setEnrollment(
        await apiFetch<MfaEnrollment>('/auth/mfa/setup', { method: 'POST', csrfToken }),
      );
      await queryClient.invalidateQueries({ queryKey: MFA_KEY });
    } catch (caught) {
      setError(errorText(caught));
    }
    setPending(false);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = formText(new FormData(event.currentTarget), 'code').replace(/\s/g, '');
    setPending(true);
    setError(null);
    try {
      const result = await apiFetch<RecoveryCodes>('/auth/mfa/confirm', {
        method: 'POST',
        csrfToken,
        body: { code },
      });
      queryClient.setQueryData<MfaStatus>(MFA_KEY, (current) =>
        current
          ? {
              ...current,
              enabled: true,
              enabledAt: new Date().toISOString(),
              recoveryCodesRemaining: result.recoveryCodes.length,
              pendingSetup: false,
            }
          : current,
      );
      // `me` carries the two-step state the studio gate reads; refetch it so the studio unblocks
      // (or re-blocks) without a reload.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MFA_KEY }),
        queryClient.invalidateQueries({ queryKey: keys.me }),
      ]);
      onCodes(result.recoveryCodes);
    } catch (caught) {
      setError(errorText(caught));
      setPending(false);
    }
  }

  if (!enrollment) {
    return (
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm text-fg-2">
            {pendingSetup
              ? 'Setup started but not finished. Enter a code from your authenticator to turn it on — until then it stays off.'
              : 'Off. Required for workspace owners and admins.'}
          </p>
        </div>
        <div className="space-y-2">
          <Button variant="primary" onClick={() => void start()} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {pendingSetup ? 'Continue setup' : 'Set up'}
          </Button>
          <FormError message={error} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
      <QrCode value={enrollment.uri} />
      <div className="min-w-0 space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2 marker:text-fg-3">
          <li>Scan the code with an authenticator app (1Password, Authy, Google Authenticator).</li>
          <li>Enter the 6-digit code it shows to finish. Two-step stays off until you do.</li>
        </ol>
        <div>
          <p className="text-xs text-fg-3">Can’t scan? Enter this key instead:</p>
          <p className="mt-1 break-all font-mono text-sm text-fg">
            {enrollment.secret.match(/.{1,4}/g)?.join(' ')}
          </p>
        </div>
        <form onSubmit={(event) => void confirm(event)} className="space-y-3">
          <FormError message={error} />
          <Field label="Code from your app" htmlFor="mfa-code">
            <CodeInput id="mfa-code" name="code" groups={[3, 3]} placeholder="000000" required />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Turn on
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEnrollment(null)}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Rendered locally so the secret never leaves the browser for a QR service. */
function QrCode({ value }: { value: string }) {
  const svg = useMemo(() => renderSVG(value, { ecc: 'M', border: 1, pixelSize: 6 }), [value]);
  return (
    <div
      role="img"
      aria-label="QR code for your authenticator app"
      className="size-44 shrink-0 rounded-md bg-white p-2 [&_svg]:size-full"
      // Markup comes from the QR library for a value the server generated, not user input.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function Enabled({ status, onCodes }: { status: MfaStatus; onCodes: (codes: string[]) => void }) {
  const me = useMe();
  const privileged = me.data?.privilegedMfaRequired === true;
  const [mode, setMode] = useState<'idle' | 'codes' | 'disable'>('idle');
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
          <div>
            <p className="text-sm text-fg">
              On{status.enabledAt ? ` since ${formatDateTime(status.enabledAt)}` : ''}
            </p>
            <p
              className={cn(
                'mt-0.5 text-xs',
                status.recoveryCodesRemaining <= 3 ? 'text-status-warn' : 'text-fg-3',
              )}
            >
              {status.recoveryCodesRemaining} recovery code
              {status.recoveryCodesRemaining === 1 ? '' : 's'} left.
              {status.recoveryCodesRemaining <= 3 ? ' Make new ones soon.' : ''}
              {privileged ? ' Required while you are an owner or admin.' : ''}
            </p>
          </div>
        </div>
        {mode === 'idle' ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setMode('codes')}>
              New recovery codes
            </Button>
            {privileged ? null : (
              <Button size="sm" variant="danger" onClick={() => setMode('disable')}>
                Turn off
              </Button>
            )}
          </div>
        ) : null}
      </div>
      {mode === 'codes' ? (
        <ConfirmForm
          action="/auth/mfa/recovery-codes"
          submitLabel="Replace recovery codes"
          note="Your old recovery codes stop working."
          onCancel={() => setMode('idle')}
          onSuccess={(result) => {
            setMode('idle');
            onCodes((result as RecoveryCodes).recoveryCodes);
          }}
        />
      ) : null}
      {mode === 'disable' ? (
        <ConfirmForm
          action="/auth/mfa/disable"
          submitLabel="Turn off two-step sign-in"
          danger
          withPassword
          onCancel={() => setMode('idle')}
          onSuccess={() => setMode('idle')}
        />
      ) : null}
    </div>
  );
}

function ConfirmForm({
  action,
  submitLabel,
  note,
  danger = false,
  withPassword = false,
  onCancel,
  onSuccess,
}: {
  action: string;
  submitLabel: string;
  note?: ReactNode;
  danger?: boolean;
  withPassword?: boolean;
  onCancel: () => void;
  onSuccess: (result: unknown) => void;
}) {
  const { csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const result = await apiFetch<unknown>(action, {
        method: 'POST',
        csrfToken,
        body: {
          code: formText(form, 'code').trim(),
          ...(withPassword ? { password: formText(form, 'password') } : {}),
        },
      });
      // `me` carries the two-step state the studio gate reads; refetch it so the studio unblocks
      // (or re-blocks) without a reload.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MFA_KEY }),
        queryClient.invalidateQueries({ queryKey: keys.me }),
      ]);
      onSuccess(result);
    } catch (caught) {
      setError(errorText(caught));
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      className="space-y-3 rounded-md border border-line bg-bg-subtle p-4"
    >
      <FormError message={error} />
      {note ? <p className="text-sm text-fg-2">{note}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {withPassword ? (
          <Field label="Password" htmlFor="mfa-password">
            <Input
              id="mfa-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </Field>
        ) : null}
        <Field label="Authenticator or recovery code" htmlFor="mfa-confirm-code">
          <Input
            id="mfa-confirm-code"
            name="code"
            required
            autoComplete="one-time-code"
            spellCheck={false}
            maxLength={16}
            className="font-mono"
          />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodesView({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `shipLua recovery codes\nEach code works once.\n\n${codes.join('\n')}\n`;

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shiplua-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium text-fg">Save your recovery codes</p>
        <p className="mt-1 text-sm text-fg-2">
          If you lose your phone, each code signs you in once. They are shown only now. Two-step
          sign-in is on for this account.
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md border border-line bg-bg-subtle p-4 font-mono text-sm text-fg sm:grid-cols-5">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => {
              setCopied(true);
            })
          }
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button size="sm" onClick={download}>
          <Download aria-hidden />
          Download
        </Button>
        <Button size="sm" variant="primary" onClick={onDone}>
          I’ve saved them
        </Button>
      </div>
    </div>
  );
}
