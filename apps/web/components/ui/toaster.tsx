'use client';

import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SwipeToast } from './swipe-toast';

/*
 * App-wide toasts. `toast()` shows one in the bottom corner and returns its id. For a change that
 * can be taken back, pass `undo`: the change is held, the toast offers Undo, and `commit` runs
 * only once the toast closes without Undo (it burned down or was swiped away). Closing the tab
 * before then simply leaves things as they were.
 *
 * `tone` picks the icon and fuse colour. A `loading` toast stays until it is updated or
 * dismissed; `toast.promise()` shows one while work runs and turns it into a success or error
 * toast with the real outcome. `progress` (0..1) draws a bar for long jobs.
 */

export type ToastTone = 'default' | 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface ToastInput {
  title: ReactNode;
  description?: ReactNode;
  tone?: ToastTone;
  /** 0..1, drawn as a bar under the text. */
  progress?: number;
  /** Shown as an Undo button; runs instead of `commit`. */
  undo?: () => void;
  /** Runs when the toast closes any way other than Undo. */
  commit?: () => void;
  /** A labelled button other than Undo, e.g. "Open" or "Retry". */
  action?: { label: string; onClick: () => void };
  duration?: number;
}

interface Entry extends ToastInput {
  id: number;
  open: boolean;
  /** Bumped on update so the toast remounts with its new duration. */
  version: number;
}

interface PromiseMessages<T> {
  loading: ReactNode;
  success: ReactNode | ((value: T) => ReactNode);
  error?: ReactNode | ((error: unknown) => ReactNode);
  description?: ReactNode;
}

export interface ToastApi {
  (input: ToastInput): number;
  update: (id: number, input: Partial<ToastInput>) => void;
  dismiss: (id: number) => void;
  success: (title: ReactNode, description?: ReactNode) => number;
  error: (title: ReactNode, description?: ReactNode) => number;
  warning: (title: ReactNode, description?: ReactNode) => number;
  promise: <T>(work: Promise<T>, messages: PromiseMessages<T>) => Promise<T>;
}

const ToastContext = createContext<ToastApi | null>(null);

let nextId = 1;

const ICONS: Record<ToastTone, ReactNode> = {
  default: null,
  success: <CheckCircle2 className="text-ok" />,
  error: <XCircle className="text-danger" />,
  warning: <AlertTriangle className="text-warn" />,
  info: <Info className="text-accent" />,
  loading: <Loader2 className="animate-spin text-fg-3" />,
};

const FUSE: Record<ToastTone, string> = {
  default: 'var(--color-accent)',
  success: 'var(--color-ok)',
  error: 'var(--color-danger)',
  warning: 'var(--color-warn)',
  info: 'var(--color-accent)',
  loading: 'var(--color-accent)',
};

function defaultDuration(input: ToastInput): number {
  if (input.duration !== undefined) return input.duration;
  if (input.tone === 'loading') return 0;
  if (input.undo) return 5000;
  if (input.tone === 'error' || input.action) return 7000;
  return 3500;
}

/** The text of an error worth showing: the API's safe message, never a stack. */
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error && typeof error === 'object' && 'body' in error) {
    const body = (error as { body?: { message?: unknown } }).body;
    if (typeof body?.message === 'string' && body.message) return body.message;
  }
  return fallback;
}

export function Toaster({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const show = useCallback((input: ToastInput) => {
    const id = nextId++;
    setEntries((current) => [...current.slice(-4), { ...input, id, open: true, version: 0 }]);
    return id;
  }, []);
  const update = useCallback((id: number, input: Partial<ToastInput>) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...input, version: entry.version + 1 } : entry,
      ),
    );
  }, []);
  const dismiss = useCallback((id: number) => {
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, open: false } : entry)),
    );
  }, []);
  const remove = (id: number) =>
    setEntries((current) => current.filter((entry) => entry.id !== id));

  const api = useMemo<ToastApi>(() => {
    const fn = ((input: ToastInput) => show(input)) as ToastApi;
    fn.update = update;
    fn.dismiss = dismiss;
    fn.success = (title, description) => show({ title, description, tone: 'success' });
    fn.error = (title, description) => show({ title, description, tone: 'error' });
    fn.warning = (title, description) => show({ title, description, tone: 'warning' });
    fn.promise = async (work, messages) => {
      const id = show({
        title: messages.loading,
        description: messages.description,
        tone: 'loading',
      });
      try {
        const value = await work;
        update(id, {
          tone: 'success',
          title:
            typeof messages.success === 'function' ? messages.success(value) : messages.success,
          description: undefined,
          duration: 3500,
        });
        return value;
      } catch (error) {
        update(id, {
          tone: 'error',
          title:
            typeof messages.error === 'function'
              ? messages.error(error)
              : (messages.error ?? 'That didn’t work'),
          description: errorMessage(error),
          duration: 7000,
        });
        throw error;
      }
    };
    return fn;
  }, [show, update, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-50 flex w-[min(356px,calc(100vw-32px))] flex-col items-end sm:right-6 sm:bottom-6"
      >
        {entries.map((entry) => {
          const tone = entry.tone ?? 'default';
          const actionLabel = entry.undo ? 'Undo' : (entry.action?.label ?? '');
          return (
            <div key={entry.id} className="pointer-events-auto w-full">
              <SwipeToast
                key={entry.version}
                inline
                open={entry.open}
                icon={ICONS[tone]}
                title={entry.title}
                description={
                  entry.progress !== undefined ? (
                    <ToastProgress value={entry.progress} description={entry.description} />
                  ) : (
                    entry.description
                  )
                }
                actionLabel={actionLabel}
                onAction={entry.undo ?? entry.action?.onClick}
                duration={defaultDuration(entry)}
                dismissible={tone !== 'loading'}
                background="var(--color-tip)"
                color="var(--color-tip-fg)"
                fuseColor={FUSE[tone]}
                className="shadow-pop"
                onClose={(reason) => {
                  if (reason !== 'action') entry.commit?.();
                  remove(entry.id);
                }}
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

function ToastProgress({ value, description }: { value: number; description?: ReactNode }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <span className="flex flex-col gap-1">
      {description ? <span>{description}</span> : null}
      <span
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="block h-1 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_15%,transparent)]"
      >
        <span
          className="block h-full rounded-full bg-accent transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </span>
    </span>
  );
}

export function useToast(): ToastApi {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast must be used inside <Toaster>');
  return toast;
}
