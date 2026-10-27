'use client';

import type { ReportKindDto } from '@luaflow/contracts';
import { Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { REPORT_KIND_LABEL, useSendReport } from '@/lib/trust';

const OPEN_EVENT = 'shiplua:report-problem';

/** Opens the report dialog from anywhere in the dashboard (the account menu, the Help page). */
export function openReportDialog(kind: ReportKindDto = 'BUG') {
  window.dispatchEvent(new CustomEvent<ReportKindDto>(OPEN_EVENT, { detail: kind }));
}

const KIND_HINT: Record<ReportKindDto, { title: string; details: string }> = {
  BUG: {
    title: 'The Releases page stays blank',
    details: 'What did you do, what did you expect, and what happened instead?',
  },
  FEEDBACK: {
    title: 'The task board feels slow with 200 tasks',
    details: 'What works, what gets in the way, what you would change.',
  },
  IDEA: {
    title: 'Let me schedule a release announcement',
    details: 'What would you like ShipLua to do, and what would it save you?',
  },
};

/**
 * The bug report and feedback form. Mounted once in the dashboard shell; it attaches the page
 * the person was on, and never anything from the page itself.
 */
export function ReportProblemDialog() {
  const { org, csrfToken, href } = useOrg();
  const pathname = usePathname();
  const toast = useToast();
  const send = useSendReport(csrfToken);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ReportKindDto>('BUG');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const onOpen = (event: Event) => {
      setKind((event as CustomEvent<ReportKindDto>).detail ?? 'BUG');
      setError(null);
      setFieldErrors({});
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    try {
      await send.mutateAsync({
        kind,
        title: formText(form, 'title'),
        details: formText(form, 'details'),
        page: pathname,
        orgId: org.id,
        allowContact: form.get('allowContact') === 'on',
      });
      setOpen(false);
      toast({
        title: kind === 'BUG' ? 'Bug report sent' : 'Thanks, we got it',
        description: 'Follow its status on Help and feedback.',
      });
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('Your report was not sent. Check your connection and try again.');
      }
    }
  }

  const hint = KIND_HINT[kind];
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[6vh] left-1/2 z-50 max-h-[88vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <form onSubmit={(event) => void onSubmit(event)} noValidate>
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <Dialog.Title className="text-base font-semibold tracking-tight">
                  Report a problem or share feedback
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                  It goes straight to the ShipLua team. You can follow it on{' '}
                  <Link
                    href={href('/help')}
                    onClick={() => setOpen(false)}
                    className="text-fg-2 underline underline-offset-4 hover:text-fg"
                  >
                    Help and feedback
                  </Link>
                  .
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close">
                  <X aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <div className="space-y-4 px-5 py-5">
              <fieldset>
                <legend className="text-xs font-medium text-fg-2">What is it?</legend>
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-md bg-bg-subtle p-1 hairline">
                  {(Object.keys(REPORT_KIND_LABEL) as ReportKindDto[]).map((value) => (
                    <label
                      key={value}
                      className={cn(
                        'flex h-7 cursor-pointer items-center justify-center rounded-sm text-xs text-fg-2 transition-colors hover:text-fg has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                        kind === value && 'bg-surface-3 text-fg hairline',
                      )}
                    >
                      <input
                        type="radio"
                        name="kind"
                        value={value}
                        checked={kind === value}
                        onChange={() => setKind(value)}
                        className="sr-only"
                      />
                      {REPORT_KIND_LABEL[value]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Title" htmlFor="report-title" error={fieldErrors.title}>
                <Input
                  id="report-title"
                  name="title"
                  required
                  maxLength={140}
                  autoFocus
                  placeholder={hint.title}
                  aria-invalid={fieldErrors.title ? true : undefined}
                />
              </Field>
              <Field
                label="Details"
                htmlFor="report-details"
                error={fieldErrors.details}
                hint="Leave out passwords, API keys and anything private."
              >
                <Textarea
                  id="report-details"
                  name="details"
                  required
                  minLength={10}
                  maxLength={5000}
                  placeholder={hint.details}
                  className="min-h-32 font-sans text-sm leading-6"
                  aria-invalid={fieldErrors.details ? true : undefined}
                />
              </Field>
              <label className="flex items-start gap-2.5 text-sm text-fg-2">
                <input
                  type="checkbox"
                  name="allowContact"
                  className="mt-1 size-3.5 accent-[var(--color-accent)]"
                />
                <span>
                  The team may email me about this.
                  <span className="block text-xs text-fg-3">
                    We also attach the page you are on ({pathname}) and your browser name.
                  </span>
                </span>
              </label>
              <FormError message={error} />
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={send.isPending}>
                {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Send
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
