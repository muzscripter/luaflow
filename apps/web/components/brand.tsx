import { cn } from '@/lib/cn';

/**
 * ShipLua mark: a sail over a wave, the moment an update leaves port. Two flat sails and one
 * stroke, drawn on a 24px grid so it holds at 16px.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn('size-5', className)}>
      <rect width="24" height="24" rx="6" className="fill-fg" />
      <path d="M12.75 4.5V14h6.25z" className="fill-bg" />
      <path d="M11.25 7.5V14H6.5z" className="fill-bg" opacity="0.55" />
      <path
        d="M5 17.5c2.33 1.5 4.67 1.5 7 0s4.67-1.5 7 0"
        className="stroke-bg"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.025em]">ShipLua</span>
    </span>
  );
}
