'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { FormError, type FormErrorValue } from '@/components/app/form-error';
import { DialogFooter, DialogShell } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { errorMessage, friendlyError } from '@/lib/api-errors';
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
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      title={title}
      description={description}
      size={wide ? 'lg' : 'sm'}
    >
      {children}
    </DialogShell>
  );
}

export function DialogActions({ pending, submitLabel }: { pending: boolean; submitLabel: string }) {
  return <DialogFooter pending={pending} submitLabel={submitLabel} className="mt-0 pt-2" />;
}

export const errorText = (error: unknown) => errorMessage(error);

/** Name and visibility for a saved query or funnel. */
export function SaveDialog({
  title,
  description,
  trigger,
  defaultName = '',
  defaultVisibility = 'STUDIO',
  onSave,
}: {
  title: string;
  description: string;
  trigger: ReactNode;
  defaultName?: string;
  defaultVisibility?: 'PRIVATE' | 'STUDIO';
  onSave: (input: { name: string; visibility: 'PRIVATE' | 'STUDIO' }) => Promise<unknown>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const [error, setError] = useState<FormErrorValue | null>(null);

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
      toast.success('Saved');
    } catch (caught) {
      setError(friendlyError(caught));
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
        <FormError error={error} />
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
          <Select id={`${id}-visibility`} name="visibility" defaultValue={defaultVisibility}>
            <option value="STUDIO">Everyone in the studio</option>
            <option value="PRIVATE">Only me</option>
          </Select>
        </Field>
        <DialogActions pending={pending} submitLabel="Save" />
      </form>
    </AnalyticsDialog>
  );
}
