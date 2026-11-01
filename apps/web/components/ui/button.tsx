'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { Slot } from 'radix-ui';
import { useCallback, useRef, type ButtonHTMLAttributes, type Ref } from 'react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium tracking-[-0.005em] transition-[background-color,border-color,color,box-shadow] duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'btn-primary bg-fg text-bg hover:bg-fg/85',
        /** The one AI action on a screen, e.g. sending to shipLua. Never more than one per view. */
        brand:
          'bg-brand text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2)] hover:bg-brand-hover',
        secondary: 'bg-surface-2 text-fg hairline hover:bg-surface-3',
        outline: 'text-fg shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-surface-2',
        ghost: 'text-fg-2 hover:bg-surface-2 hover:text-fg',
        danger: 'bg-danger/10 text-danger hairline hover:bg-danger/15',
        link: 'h-auto px-0 text-fg underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-7 px-2.5 text-xs',
        md: 'h-8 px-3 text-sm',
        lg: 'h-10 px-4 text-sm',
        icon: 'touch-hit size-8',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  ref?: Ref<HTMLButtonElement>;
  /**
   * Work is running: the spinner sits before the label, the button stays the same width, and
   * clicks are ignored (aria-disabled, not the disabled look). Ignored with `asChild`.
   */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  type,
  children,
  ref,
  style,
  onClick,
  ...props
}: ButtonProps) {
  const node = useRef<HTMLButtonElement | null>(null);
  // Width measured while idle. Loading pins it and drops the side padding to make room for the
  // spinner, so the button never changes size.
  const lockedWidth = useRef<number | null>(null);
  const setRef = useCallback(
    (element: HTMLButtonElement | null) => {
      node.current = element;
      if (typeof ref === 'function') ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  if (asChild) {
    return (
      <Slot.Root
        className={cn(buttonVariants({ variant, size }), className)}
        {...(style ? { style } : {})}
        {...(onClick ? { onClick } : {})}
        {...props}
      >
        {children}
      </Slot.Root>
    );
  }
  if (!loading) lockedWidth.current = node.current?.offsetWidth ?? null;
  return (
    <button
      ref={setRef}
      className={cn(
        buttonVariants({ variant, size }),
        loading && 'pointer-events-none px-0',
        className,
      )}
      type={type ?? 'button'}
      style={loading && lockedWidth.current ? { width: lockedWidth.current, ...style } : style}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      {...(loading ? { 'aria-disabled': true } : {})}
      {...props}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
