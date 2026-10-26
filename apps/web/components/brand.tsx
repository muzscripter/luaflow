import { cn } from '@/lib/cn';

/**
 * LuaFlow mark: an orbit with a gap and a signal point, read as "a system under watch".
 * Drawn on a 24px grid so it stays crisp at 16–32px.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn('size-5', className)}>
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="23"
        rx="6"
        className="fill-surface-3 stroke-line-strong"
      />
      <path
        d="M17.66 8.5A6.5 6.5 0 1 0 18.5 12"
        className="stroke-fg"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M12 12h6.5"
        className="stroke-fg-3"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeDasharray="1.5 2"
      />
      <circle cx="18.5" cy="8.6" r="1.9" className="fill-signal" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">LuaFlow</span>
    </span>
  );
}
