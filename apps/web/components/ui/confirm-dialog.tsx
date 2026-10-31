'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from './button';
import { DialogFooter, DialogShell } from './dialog';

/*
 * In-app replacement for window.confirm and window.alert. `confirm()` opens a dialog and resolves
 * true only when the person presses the confirm button; Escape, Cancel and clicking outside
 * resolve false. `alert()` is the same dialog with one button.
 */

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  /** Defaults to "Confirm" (or "OK" for alerts). */
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for deletes and other changes that are hard to take back. */
  tone?: 'default' | 'danger';
}

interface Pending extends ConfirmOptions {
  alert: boolean;
  resolve: (ok: boolean) => void;
}

interface ConfirmApi {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: Omit<ConfirmOptions, 'cancelLabel' | 'tone'>) => Promise<void>;
}

const ConfirmContext = createContext<ConfirmApi | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);

  const settle = useCallback((ok: boolean) => {
    current.current?.resolve(ok);
    current.current = null;
    setPending(null);
  }, []);

  const open = useCallback((options: ConfirmOptions, alert: boolean) => {
    // A second request closes the first as cancelled rather than stacking dialogs.
    current.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { ...options, alert, resolve };
      current.current = next;
      setPending(next);
    });
  }, []);

  const api = useRef<ConfirmApi>({
    confirm: (options) => open(options, false),
    alert: async (options) => {
      await open(options, true);
    },
  });

  return (
    <ConfirmContext.Provider value={api.current}>
      {children}
      <DialogShell
        open={pending !== null}
        onOpenChange={(next) => (next ? null : settle(false))}
        role="alertdialog"
        layer={60}
        hideClose
        title={pending?.title}
        description={pending?.description ?? 'Confirm or cancel'}
        descriptionHidden={!pending?.description}
      >
        <DialogFooter noCancel={pending?.alert} cancelLabel={pending?.cancelLabel}>
          <Button
            autoFocus
            variant={pending?.tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => settle(true)}
          >
            {pending?.confirmLabel ?? (pending?.alert ? 'OK' : 'Confirm')}
          </Button>
        </DialogFooter>
      </DialogShell>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmApi['confirm'] {
  const api = useContext(ConfirmContext);
  if (!api) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return api.confirm;
}

export function useAlert(): ConfirmApi['alert'] {
  const api = useContext(ConfirmContext);
  if (!api) throw new Error('useAlert must be used inside <ConfirmProvider>');
  return api.alert;
}
