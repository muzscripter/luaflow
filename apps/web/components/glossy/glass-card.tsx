import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/*
 * Glass card primitives, adapted from 21st.dev "Pricing Card" by efferd
 * (https://21st.dev/@efferd/components/pricing-card) to ShipLua's tokens.
 *
 * A card is a thin outer shell (1.5 spacing of padding, hairline ring, deep layered shadow) holding
 * an inner Header panel lit from the top, then a Body. The shadow is stacked in several layers so
 * it falls off like a real one instead of a single grey blur.
 */

/** Layered drop shadow plus a top inner highlight; reads as a lifted, glossy object on near-black. */
export const GLASS_SHADOW =
  'shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06),0_0_0_1px_rgb(255_255_255/0.07),0_1px_2px_rgb(0_0_0/0.5),0_8px_16px_-6px_rgb(0_0_0/0.55),0_32px_64px_-24px_rgb(0_0_0/0.75)]';

export function Card({
  className,
  featured = false,
  ...props
}: ComponentProps<'div'> & { featured?: boolean }) {
  return (
    <div
      className={cn(
        'relative w-full rounded-[20px] bg-white/[0.02] p-1.5 backdrop-blur-xl',
        GLASS_SHADOW,
        featured &&
          'bg-[color-mix(in_oklab,var(--color-brand,#2f5bff)_7%,transparent)] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08),0_0_0_1px_color-mix(in_oklab,var(--color-brand,#2f5bff)_45%,transparent),0_1px_2px_rgb(0_0_0/0.5),0_12px_24px_-8px_rgb(0_0_0/0.6),0_40px_80px_-28px_color-mix(in_oklab,var(--color-brand,#2f5bff)_35%,transparent)]',
        className,
      )}
      {...props}
    />
  );
}

/** The inner, top-lit panel. Put the title, the main number and the action here. */
export function Header({
  className,
  children,
  glass = true,
  ...props
}: ComponentProps<'div'> & { glass?: boolean }) {
  return (
    <div
      className={cn(
        'relative mb-1 overflow-hidden rounded-[14px] bg-white/[0.035] p-5 ring-1 ring-white/[0.06] ring-inset',
        className,
      )}
      {...props}
    >
      {glass ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-40 rounded-[inherit]"
          style={{
            background:
              'linear-gradient(180deg, rgb(255 255 255 / 0.07) 0%, rgb(255 255 255 / 0.025) 40%, transparent 100%)',
          }}
        />
      ) : null}
      <div className="relative">{children}</div>
    </div>
  );
}

export function Title({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-sm font-medium text-fg-2 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

/** Small pill for a real state ("Live", "In development"), never for marketing claims. */
export function Badge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs text-fg-2 ring-1 ring-white/15 ring-inset',
        className,
      )}
      {...props}
    />
  );
}

export function Figure({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mt-6 flex items-end gap-1.5', className)} {...props} />;
}

export function FigureValue({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn('text-4xl font-semibold tracking-[-0.04em] text-fg tabular-nums', className)}
      {...props}
    />
  );
}

export function FigureUnit({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('pb-1.5 text-sm text-fg-3', className)} {...props} />;
}

export function Body({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('space-y-5 p-4', className)} {...props} />;
}

export function Description({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm leading-6 text-fg-2', className)} {...props} />;
}

export function List({ className, ...props }: ComponentProps<'ul'>) {
  return <ul className={cn('space-y-2.5', className)} {...props} />;
}

export function ListItem({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      className={cn(
        'flex items-start gap-2.5 text-sm text-fg-2 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg',
        className,
      )}
      {...props}
    />
  );
}

export function Separator({ children, className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('flex items-center gap-3 text-xs text-fg-3', className)} {...props}>
      <span className="h-px flex-1 bg-white/10" />
      {children ? <span className="shrink-0">{children}</span> : null}
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}
