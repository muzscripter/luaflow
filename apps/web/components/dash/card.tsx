import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const PADDING = { none: '', sm: 'p-3', md: 'p-4' } as const;

/** Four small L-shaped ticks at the corners, for a panel that should read as a frame. */
function CornerTicks() {
  const tick = 'pointer-events-none absolute size-2 border-fg-4';
  return (
    <>
      <span aria-hidden className={cn(tick, '-top-px -left-px border-t border-l')} />
      <span aria-hidden className={cn(tick, '-top-px -right-px border-t border-r')} />
      <span aria-hidden className={cn(tick, '-bottom-px -left-px border-b border-l')} />
      <span aria-hidden className={cn(tick, '-right-px -bottom-px border-r border-b')} />
    </>
  );
}

/**
 * A compact dashboard panel. Header (title, description, actions) sits on one 36px row with a
 * hairline under it; there is no shadowed card chrome.
 */
export function DashCard({
  title,
  description,
  actions,
  padding = 'md',
  variant = 'default',
  as: Component = 'section',
  className,
  bodyClassName,
  collapsed,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  padding?: keyof typeof PADDING;
  /** `corners` adds frame ticks at each corner. */
  variant?: 'default' | 'corners';
  as?: 'section' | 'div' | 'article';
  className?: string;
  bodyClassName?: string;
  /** Only the header shows, as when a person folded the card away. */
  collapsed?: boolean;
  children?: ReactNode;
}) {
  const hasHeader = Boolean(title || description || actions);
  return (
    <Component
      className={cn(
        'relative min-w-0 rounded-lg bg-surface text-[13px] hairline shadow-panel',
        variant === 'corners' && 'rounded-none',
        className,
      )}
    >
      {variant === 'corners' ? <CornerTicks /> : null}
      {hasHeader ? (
        <header
          className={cn(
            'flex min-h-9 items-center justify-between gap-3 px-3 py-1.5',
            !collapsed && 'border-b border-line',
          )}
        >
          <div className="min-w-0">
            {title ? <h2 className="truncate text-[13px] font-medium text-fg">{title}</h2> : null}
            {description ? <p className="truncate text-2xs text-fg-3">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      {collapsed ? null : <div className={cn(PADDING[padding], bodyClassName)}>{children}</div>}
    </Component>
  );
}

/** A 1px rule between sections of a card. `bleed` extends it through the card's padding. */
export function CardSeparator({ bleed, className }: { bleed?: 'sm' | 'md'; className?: string }) {
  return (
    <div
      role="separator"
      className={cn(
        'my-3 h-px bg-line',
        bleed === 'sm' && '-mx-3',
        bleed === 'md' && '-mx-4',
        className,
      )}
    />
  );
}
