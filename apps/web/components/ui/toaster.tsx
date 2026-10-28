'use client';

import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { errorMessage as mapErrorMessage, friendlyError } from '@/lib/api-errors';
import { SwipeToast } from './swipe-toast';

/*
 * App-wide toasts. `toast()` shows one in the top-right corner (above bottom chrome such as the
 * Studio sign-in prompt) and returns its id. For a change that can be taken back, pass `undo`:
 * the change is held, the toast offers Undo, and `commit` runs only once the toast closes without
 * Undo (it burned down or was swiped away). Closing the tab before then simply leaves things as
 * they were.
 *
 * `tone` picks the icon and fuse colour. A `loading` toast stays until it is updated or
 * dismissed; `toast.promise()` shows one while work runs and turns it into a success or error
 * toast with the real outcome. `progress` (0..1) draws a bar for long jobs.
 */

export type ToastTone = 'default' | 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface ToastAction {
  label: string;
  onClick?: () => void;
  /** In-app or absolute path; resolved against the current org when it starts with `/` and looks local. */
  href?: string;
}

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
  /** A labelled button other than Undo, e.g. "Open", "Retry", or "Set up the SDK". */
  action?: ToastAction;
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
  error: (title: ReactNode, description?: ReactNode, action?: ToastAction) => number;
  warning: (title: ReactNode, description?: ReactNode) => number;
  promise: <T>(work: Promise<T>, messages: PromiseMessages<T>) => Promise<T>;
  /** Error toast from any thrown value, with friendly copy and a setup action when relevant. */
  fromError: (error: unknown, title?: string) => number;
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

/** Strip values that would render as the words "null" / "undefined" in a toast. */
function cleanNode(value: ReactNode): ReactNode | undefined {
  if (value === null || value === undefined || value === false) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return undefined;
    return trimmed;
  }
  if (typeof value === 'number' && Number.isNaN(value)) return undefined;
  return value;
}

/** The text of an error worth showing: the API's safe message, never a stack. */
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  return mapErrorMessage(error, fallback);
}

/** Prefix an in-app path with the current org slug when we are under `/app/:slug`. */
function resolveHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  if (/^https?:\/\//i.test(href)) return href;
  if (
    href.startsWith('/docs') ||
    href.startsWith('/login') ||
    href.startsWith('/signup') ||
    href.startsWith('/app/') ||
    href.startsWith('/status') ||
    href.startsWith('/changelog')
  ) {
    return href;
  }
  if (typeof window !== 'undefined' && href.startsWith('/')) {
    const match = window.location.pathname.match(/^\/app\/([^/]+)/);
    if (match?.[1]) return `/app/${match[1]}${href}`;
  }
  return href;
}

export function Toaster({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const show = useCallback((input: ToastInput) => {
    const id = nextId++;
    const title = cleanNode(input.title) ?? 'Notice';
    const description = cleanNode(input.description);
    setEntries((current) => [
      ...current.slice(-4),
      { ...input, title, description, id, open: true, version: 0 },
    ]);
    return id;
  }, []);
  const update = useCallback((id: number, input: Partial<ToastInput>) => {
    setEntries((current) =>
      current.map((entry) => {
        if (entry.id !== id) return entry;
        const next = { ...entry, ...input, version: entry.version + 1 };
        if ('title' in input) next.title = cleanNode(input.title) ?? entry.title;
        if ('description' in input) next.description = cleanNode(input.description);
        return next;
      }),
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
    fn.error = (title, description, action) =>
      show({ title, description, tone: 'error', ...(action ? { action } : {}) });
    fn.warning = (title, description) => show({ title, description, tone: 'warning' });
    fn.fromError = (error, title) => {
      const mapped = friendlyError(error);
      return show({
        title: title ?? mapped.title,
        description: mapped.description,
        tone: 'error',
        ...(mapped.action
          ? { action: { label: mapped.action.label, href: mapped.action.href } }
          : {}),
      });
    };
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
        const mapped = friendlyError(error);
        update(id, {
          tone: 'error',
          title:
            typeof messages.error === 'function'
              ? messages.error(error)
              : (messages.error ?? mapped.title),
          description: mapped.description,
          duration: 7000,
          ...(mapped.action
            ? { action: { label: mapped.action.label, href: mapped.action.href } }
            : {}),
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
        className="pointer-events-none fixed top-[calc(12px+env(safe-area-inset-top,0px))] right-4 z-50 flex w-[min(356px,calc(100vw-32px))] flex-col items-end sm:top-4 sm:right-6"
      >
        {entries.map((entry) => {
          const tone = entry.tone ?? 'default';
          const href = resolveHref(entry.action?.href); // runtime path, not React context
          const actionLabel = entry.undo ? 'Undo' : (entry.action?.label ?? '');
          const onAction = entry.undo
            ? entry.undo
            : entry.action?.onClick
              ? entry.action.onClick
              : undefined;
          return (
            <div key={entry.id} className="pointer-events-auto w-full">
              <SwipeToast
                key={entry.version}
                inline
                edge="top"
                open={entry.open}
                icon={ICONS[tone]}
                title={entry.title}
                description={
                  entry.progress !== undefined ? (
                    <ToastProgress value={entry.progress} description={entry.description} />
                  ) : href && !entry.undo ? (
                    <ToastDescriptionWithLink
                      description={entry.description}
                      href={href}
                      label={entry.action!.label}
                    />
                  ) : (
                    entry.description
                  )
                }
                actionLabel={entry.undo || entry.action?.onClick ? actionLabel : ''}
                onAction={onAction}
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

function ToastDescriptionWithLink({
  description,
  href,
  label,
}: {
  description?: ReactNode;
  href: string;
  label: string;
}) {
  return (
    <span className="flex flex-col gap-1">
      {description ? <span>{description}</span> : null}
      <Link
        href={href}
        className="font-medium text-tip-fg underline underline-offset-2 hover:opacity-90"
      >
        {label}
      </Link>
    </span>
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
