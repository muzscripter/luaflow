import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/**
 * Compact status chip (shadcn-style). Prefer a single use per region — not decorative pill rows.
 */
export const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-2xs font-medium whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-surface-2 text-fg-2 hairline',
        secondary: 'bg-white/[0.04] text-fg-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]',
        outline: 'text-fg-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
        accent:
          'bg-accent/[0.08] text-fg-2 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_25%,transparent)]',
        warn: 'bg-status-warn/10 text-status-warn shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-status-warn)_35%,transparent)]',
        ok: 'bg-ok/10 text-ok shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-ok)_35%,transparent)]',
      },
    },
    defaultVariants: { variant: 'secondary' },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
