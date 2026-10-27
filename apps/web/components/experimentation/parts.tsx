'use client';

import { Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useProject } from '@/lib/queries';

export type Tone = 'ok' | 'warn' | 'danger' | 'idle' | 'accent';

/** Sections of experimentation for one experience, as secondary tabs under the header. */
const SECTIONS = [
  ['experiments', 'Experiments'],
  ['segments', 'Segments'],
  ['configs', 'Remote configs'],
  ['integration', 'Integration'],
] as const;
export type Section = (typeof SECTIONS)[number][0];

/** Page header for every experimentation page: breadcrumbs back to the experience. */
export function ExpHeader({
  projectId,
  title,
  description,
  actions,
  meta,
  crumbs = [],
}: {
  projectId: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  crumbs?: { label: string; href: string }[];
}) {
  const { org, href } = useOrg();
  const project = useProject(org.id, projectId);
  return (
    <PageHeader
      crumbs={[
        { label: 'Experiences', href: href('/experiences') },
        { label: project.data?.name ?? 'Experience', href: href(`/experiences/${projectId}`) },
        ...crumbs,
      ]}
      title={title}
      description={description}
      actions={actions}
      meta={meta}
    />
  );
}

export function ExpNav({ projectId, current }: { projectId: string; current: Section }) {
  const { href } = useOrg();
  return (
    <div className="border-b border-line">
      <nav
        aria-label="Experimentation"
        className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8"
      >
        {SECTIONS.map(([value, label]) => (
          <Link
            key={value}
            href={href(`/experiences/${projectId}/${value}`)}
            aria-current={current === value ? 'page' : undefined}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors',
              current === value
                ? 'border-fg text-fg'
                : 'border-transparent text-fg-3 hover:text-fg',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
  idle: 'text-fg-2',
  accent: 'text-fg',
};

/** A status as a dot and a word, the same everywhere a status appears. */
export function StatusChip({
  tone,
  label,
  pulse,
  className,
}: {
  tone: Tone;
  label: string;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-sm bg-surface-2 px-1.5 text-2xs font-medium whitespace-nowrap hairline',
        TONE_TEXT[tone],
        className,
      )}
    >
      <StatusDot tone={tone} {...(pulse ? { pulse } : {})} />
      {label}
    </span>
  );
}

/** Field errors keyed by path, and a message when the error is not about one field. */
export function readApiError(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    const fields = Object.fromEntries((error.body.details ?? []).map((d) => [d.path, d.message]));
    if (error.status === 404) {
      return { fields, message: 'This isn’t available yet on this server. Try again later.' };
    }
    return { fields, message: error.body.message };
  }
  return { fields: {} as Record<string, string>, message: fallback };
}

/**
 * Confirms a step before it happens, saying what it changes. Used for anything that reaches live
 * players or cannot be undone from here.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  onConfirm,
  pending,
  error,
  danger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  pending?: boolean;
  error?: string | null;
  danger?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-50 max-h-[80dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <Dialog.Title className="text-base font-semibold tracking-tight">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <div className="space-y-4 px-5 py-5">
            <Dialog.Description asChild>
              <div className="space-y-3 text-sm leading-6 text-fg-2">{children}</div>
            </Dialog.Description>
            <FormError message={error ?? null} />
          </div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <Dialog.Close asChild>
              <Button variant="ghost">Keep as is</Button>
            </Dialog.Close>
            <Button variant={danger ? 'danger' : 'primary'} disabled={pending} onClick={onConfirm}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Horizontal scroll for wide tables on small screens, inside the panel's hairline. */
export function TableFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
      <table className="w-full min-w-[720px] text-left text-sm">
        <caption className="sr-only">{label}</caption>
        {children}
      </table>
    </div>
  );
}

export const th = 'px-3 py-2 text-xs font-normal text-fg-3';
export const td = 'px-3 py-2.5 align-middle';

/** Drawer from the right, full width on phones. */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold tracking-tight">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
