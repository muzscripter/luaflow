'use client';

import { Loader2, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';

/** The app's dialog frame (as in New experience), for analytics forms. */
export function AnalyticsDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  wide,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: ReactNode;
  title: string;
  description: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          className={cn(
            'fixed top-[8vh] left-1/2 z-50 max-h-[84vh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-lg bg-surface p-6 shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline',
            wide ? 'max-w-2xl' : 'max-w-md',
          )}
        >
          <Dialog.Title className="font-display text-lg font-semibold tracking-tight">
            {title}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-2">{description}</Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DialogActions({ pending, submitLabel }: { pending: boolean; submitLabel: string }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <Dialog.Close asChild>
        <Button variant="ghost">Cancel</Button>
      </Dialog.Close>
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {submitLabel}
      </Button>
    </div>
  );
}

export const errorText = (error: unknown) =>
  error instanceof ApiError ? error.body.message : 'Something went wrong. Try again.';

/** Name and visibility for a saved query or funnel. */
export function SaveDialog({
  title,
  description,
  trigger,
  defaultName = '',
  onSave,
}: {
  title: string;
  description: string;
  trigger: ReactNode;
  defaultName?: string;
  onSave: (input: { name: string; visibility: 'PRIVATE' | 'STUDIO' }) => Promise<unknown>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      await onSave({
        name: formText(form, 'name').trim(),
        visibility: form.get('visibility') === 'PRIVATE' ? 'PRIVATE' : 'STUDIO',
      });
      setOpen(false);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <AnalyticsDialog
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      title={title}
      description={description}
    >
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
        <FormError message={error} />
        <Field label="Name" htmlFor={`${id}-name`}>
          <Input
            id={`${id}-name`}
            name="name"
            required
            maxLength={100}
            defaultValue={defaultName}
            autoFocus
          />
        </Field>
        <Field label="Who can see it" htmlFor={`${id}-visibility`}>
          <Select id={`${id}-visibility`} name="visibility" defaultValue="STUDIO">
            <option value="STUDIO">Everyone in the studio</option>
            <option value="PRIVATE">Only me</option>
          </Select>
        </Field>
        <DialogActions pending={pending} submitLabel="Save" />
      </form>
    </AnalyticsDialog>
  );
}
