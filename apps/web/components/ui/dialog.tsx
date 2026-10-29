'use client';

import { Loader2, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';

/*
 * The one dialog frame. Every modal goes through DialogShell (centred card) or, for sheets and
 * palettes with their own layout, DialogOverlay. Overlay: bg-black/60, no blur, a plain fade.
 * The card pops in and out (globals.css); both stay still under reduced motion.
 */

const SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-2xl' } as const;

export type DialogSize = keyof typeof SIZES;

export function DialogOverlay({ className, ...props }: ComponentProps<typeof Dialog.Overlay>) {
  return (
    <Dialog.Overlay
      data-dialog-overlay=""
      className={cn('fixed inset-0 z-40 bg-black/60', className)}
      {...props}
    />
  );
}

export interface DialogShellProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Element that opens the dialog; focus returns to it on close. */
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Keep the description for screen readers only. */
  descriptionHidden?: boolean;
  /** Small label above the title. */
  eyebrow?: ReactNode;
  size?: DialogSize;
  /** "alertdialog" for confirmations that need an answer. */
  role?: 'dialog' | 'alertdialog';
  /** Stacking level: 50 by default, 60 for confirmations that open over other dialogs. */
  layer?: 50 | 60;
  className?: string;
  onCloseAutoFocus?: ComponentProps<typeof Dialog.Content>['onCloseAutoFocus'];
  /** Accessible name of the corner close button. */
  closeLabel?: string;
  /** Hide the corner close button (confirmations close through their buttons). */
  hideClose?: boolean;
  children?: ReactNode;
}

export function DialogShell({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  descriptionHidden,
  eyebrow,
  size = 'sm',
  role,
  layer = 50,
  className,
  onCloseAutoFocus,
  hideClose,
  closeLabel = 'Close',
  children,
}: DialogShellProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <DialogOverlay className={layer === 60 ? 'z-[60]' : 'z-40'} />
        <Dialog.Content
          {...(role ? { role } : {})}
          {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}
          className={cn(
            'fixed top-[10vh] left-1/2 max-h-[85dvh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-xl bg-surface p-5 shadow-pop hairline',
            layer === 60 ? 'z-[60]' : 'z-50',
            SIZES[size],
            className,
          )}
        >
          <div className={hideClose ? undefined : 'pr-10'}>
            {eyebrow ? <p className="t-eyebrow mb-1 text-fg-3">{eyebrow}</p> : null}
            <Dialog.Title className="t-h3">{title}</Dialog.Title>
            <Dialog.Description asChild>
              <div
                className={
                  description && !descriptionHidden ? 'mt-1 text-sm leading-6 text-fg-2' : 'sr-only'
                }
              >
                {description ?? title}
              </div>
            </Dialog.Description>
          </div>
          {hideClose ? null : (
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={closeLabel}
                className="absolute top-3 right-3"
              >
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface DialogFooterProps {
  /** Submit button text. Leave out when `children` supplies the buttons. */
  submitLabel?: string;
  /** primary by default, danger for destructive confirms, brand only for the view's AI action. */
  tone?: 'primary' | 'danger' | 'brand';
  pending?: boolean;
  cancelLabel?: string;
  /** Leave out Cancel (alerts with one button). */
  noCancel?: boolean;
  className?: string;
  /** Extra buttons, placed between Cancel and the submit button. */
  children?: ReactNode;
}

/** Cancel (secondary, closes the dialog) and a submit button for the surrounding form. */
export function DialogFooter({
  submitLabel,
  tone = 'primary',
  pending = false,
  cancelLabel = 'Cancel',
  noCancel = false,
  className,
  children,
}: DialogFooterProps) {
  return (
    <div className={cn('mt-5 flex flex-wrap justify-end gap-2', className)}>
      {noCancel ? null : (
        <Dialog.Close asChild>
          <Button variant="secondary">{cancelLabel}</Button>
        </Dialog.Close>
      )}
      {children}
      {submitLabel ? (
        <Button type="submit" variant={tone} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {submitLabel}
        </Button>
      ) : null}
    </div>
  );
}
