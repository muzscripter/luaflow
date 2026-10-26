import { cn } from '@/lib/cn';

/**
 * LuaFlow mark: two nested channels that run down and turn into the same output, each ending
 * at a node. Reads as code flowing into a checked result. Drawn on a 24px grid for 16–32px.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn('size-5', className)}>
      <rect width="24" height="24" rx="6" className="fill-fg" />
      <path
        d="M7 5.5V12a5.5 5.5 0 0 0 5.5 5.5h2.75"
        className="stroke-bg"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M11.25 5.5V9.5a3.25 3.25 0 0 0 3.25 3.25h.75"
        className="stroke-bg"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <circle cx="18" cy="17.5" r="1.75" className="fill-bg" />
      <circle cx="18" cy="12.75" r="1.75" className="fill-bg" opacity="0.55" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.025em]">LuaFlow</span>
    </span>
  );
}
