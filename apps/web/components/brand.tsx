import { cn } from '@/lib/cn';

/**
 * ShipLua mark: a crescent moon with a blue star, the update going out. One shape and one dot,
 * drawn on a 24px grid so it holds at 16px. "plain" sits straight on the page; "tile" puts it
 * on a rounded square for app icons and the browser tab.
 */
export function LogoMark({
  className,
  variant = 'plain',
}: {
  className?: string;
  variant?: 'plain' | 'tile';
}) {
  if (variant === 'tile') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn('size-5', className)}>
        <rect width="24" height="24" rx="6" className="fill-fg" />
        <path d="M13.8 5.3a7 7 0 1 0 4.9 11.4A5.6 5.6 0 0 1 13.8 5.3z" className="fill-bg" />
        <circle cx="17.3" cy="7.2" r="1.6" fill="#2f5bff" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn('size-5', className)}>
      <path d="M12.6 2.4a9.6 9.6 0 1 0 8.9 13.5A7.6 7.6 0 0 1 12.6 2.4z" className="fill-fg" />
      <circle cx="18.6" cy="5.2" r="2.1" fill="#2f5bff" />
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
