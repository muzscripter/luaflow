'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { SwipeToast } from './swipe-toast';

/*
 * App-wide toasts. `toast()` shows one in the bottom corner. For a change that can be taken back,
 * pass `undo`: the change is held, the toast offers Undo, and `commit` runs only once the toast
 * closes without Undo (it burned down or was swiped away). Closing the tab before then simply
 * leaves things as they were.
 */

interface ToastInput {
  title: ReactNode;
  description?: ReactNode;
  /** Shown as an Undo button; runs instead of `commit`. */
  undo?: () => void;
  /** Runs when the toast closes any way other than Undo. */
  commit?: () => void;
  duration?: number;
}

interface Entry extends ToastInput {
  id: number;
}

const ToastContext = createContext<((input: ToastInput) => void) | null>(null);

let nextId = 1;

export function Toaster({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const toast = useCallback((input: ToastInput) => {
    setEntries((current) => [...current, { ...input, id: nextId++ }]);
  }, []);
  const remove = (id: number) =>
    setEntries((current) => current.filter((entry) => entry.id !== id));

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-50 flex w-[min(356px,calc(100vw-32px))] flex-col items-end sm:right-6 sm:bottom-6"
      >
        {entries.map((entry) => (
          <div key={entry.id} className="pointer-events-auto w-full">
            <SwipeToast
              inline
              title={entry.title}
              description={entry.description}
              actionLabel={entry.undo ? 'Undo' : ''}
              onAction={entry.undo}
              duration={entry.duration ?? (entry.undo ? 5000 : 3000)}
              background="var(--color-tip)"
              color="var(--color-tip-fg)"
              fuseColor="var(--color-accent)"
              className="shadow-pop"
              onClose={(reason) => {
                if (reason !== 'action') entry.commit?.();
                remove(entry.id);
              }}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast must be used inside <Toaster>');
  return useMemo(() => toast, [toast]);
}
